"""Iterative multi-parameter frame curation tool for C-drama episodes.

Subcommands:
  scan        -- Coarse sweep across video files (with optional episode filter),
                 genre-hue/depth/subtitle/anchor scoring, deduplication & contact sheets
  refine      -- Micro-window sampling around top picks + lossless FFmpeg PNG export
  save-preset -- Persist an improved params.json preset cleanly inside examples/
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import math
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

VIDEO_EXTS = {".mkv", ".mp4", ".mov", ".avi", ".webm", ".m4v"}
EXAMPLES_DIR = Path(__file__).resolve().parent.parent / "examples"

DEFAULT_PARAMS: dict[str, Any] = {
    "name": "default",
    "skip_start_sec": 120,
    "skip_end_sec": 130,
    "step_sec": 18,
    "max_per_episode": 3,
    "min_hash_distance": 12,
    "min_mean_luma": 20,
    "max_mean_luma": 225,
    "subtitle_band": [0.78, 0.96],
    "subtitle_hard_reject_score": 0.2,
    "prefer_shot_mode": "establishing_or_duo",
    "target_hue_deg": None,
    "weights": {
        "sharpness": 1.3,
        "clean_frame": 1.0,
        "lighting": 1.4,
        "color_harmony": 1.5,
        "subtitle_cleanliness": 2.0,
        "negative_space": 1.2,
        "pose_calm": 1.2,
        "shot_scale": 1.2,
        "depth_separation": 1.3,
    },
}


def natural_sort_key(path: Path) -> list[Any]:
    return [
        int(tok) if tok.isdigit() else tok.lower()
        for tok in re.split(r"(\d+)", path.name)
    ]


def load_params(params_path: str | None) -> dict[str, Any]:
    merged = json.loads(json.dumps(DEFAULT_PARAMS))
    if not params_path:
        return merged
    user_cfg = json.loads(Path(params_path).read_text(encoding="utf-8"))
    for k, v in user_cfg.items():
        if k == "weights" and isinstance(v, dict):
            merged["weights"].update(v)
        else:
            merged[k] = v
    return merged


def probe_video_duration(video_path: Path, cap: cv2.VideoCapture) -> float:
    """Resolve video duration accurately via ffprobe with OpenCV fallback."""
    try:
        proc = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=noprint_wrappers=1:nokey=1",
                str(video_path),
            ],
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            val = float(proc.stdout.strip())
            if math.isfinite(val) and val > 0:
                return val
    except Exception:
        pass

    fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
    frames = cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0.0
    return float(frames / max(1.0, fps))


def read_frame_at_sec(cap: cv2.VideoCapture, sec: float) -> np.ndarray | None:
    cap.set(cv2.CAP_PROP_POS_MSEC, max(0.0, sec * 1000.0))
    ok, frame = cap.read()
    if not ok or frame is None:
        return None
    return frame


def read_frame_window(
    cap: cv2.VideoCapture,
    fps: float,
    sec: float,
    delta: float,
    duration: float,
) -> tuple[np.ndarray | None, np.ndarray | None, np.ndarray | None]:
    """Read (frame, prev_f, next_f) with a single forward seek to avoid 3x keyframe re-decodes."""
    safe_fps = fps if fps and fps > 1.0 else 25.0
    t_prev = max(0.0, sec - delta)
    cap.set(cv2.CAP_PROP_POS_MSEC, t_prev * 1000.0)
    ok_p, first_f = cap.read()
    if not ok_p or first_f is None:
        return read_frame_at_sec(cap, sec), None, None

    gap_before = max(0, int(round((sec - t_prev) * safe_fps)))
    if gap_before == 0:
        frame = first_f
        prev_f = None
    else:
        prev_f = first_f
        for _ in range(gap_before - 1):
            if not cap.grab():
                return None, None, None
        ok_c, frame = cap.read()
        if not ok_c or frame is None:
            return None, None, None

    next_f: np.ndarray | None = None
    if sec + delta < duration - 0.05:
        gap_after = max(1, int(round(delta * safe_fps)))
        for _ in range(gap_after - 1):
            if not cap.grab():
                return frame, prev_f, None
        ok_n, nf = cap.read()
        if ok_n and nf is not None:
            next_f = nf

    return frame, prev_f, next_f


def compute_dhash(gray: np.ndarray) -> int:
    resized = cv2.resize(gray, (9, 8), interpolation=cv2.INTER_AREA)
    diff = resized[:, 1:] > resized[:, :-1]
    bits = 0
    for val in diff.flatten():
        bits = (bits << 1) | int(bool(val))
    return bits


def hamming_distance(a: int, b: int) -> int:
    return (a ^ b).bit_count()


def load_face_cascade() -> cv2.CascadeClassifier | None:
    xml_path = os.path.join(cv2.data.haarcascades, "haarcascade_frontalface_default.xml")
    if not os.path.exists(xml_path):
        return None
    clf = cv2.CascadeClassifier(xml_path)
    return clf if not clf.empty() else None


def detect_surface_anchors(edges: np.ndarray) -> list[dict[str, Any]]:
    """Suggest calm spatial zones where diegetic UI labels fit naturally in depth."""
    h, w = edges.shape
    zones = [
        ("upper-left", 22, 22, (0.06, 0.34), (0.06, 0.36)),
        ("upper-right", 78, 22, (0.06, 0.34), (0.64, 0.94)),
        ("mid-left", 20, 50, (0.36, 0.68), (0.05, 0.32)),
        ("mid-right", 78, 50, (0.36, 0.68), (0.68, 0.95)),
        ("lower-left", 22, 74, (0.68, 0.86), (0.06, 0.36)),
        ("lower-right", 78, 74, (0.68, 0.86), (0.64, 0.94)),
    ]
    ranked = []
    for name, cx_pct, cy_pct, (y0, y1), (x0, x1) in zones:
        roi = edges[int(h * y0) : int(h * y1), int(w * x0) : int(w * x1)]
        clutter = float(np.mean(roi > 0)) if roi.size else 1.0
        calmness = round(max(0.0, 1.0 - clutter / 0.16), 3)
        ranked.append({"zone": name, "x": cx_pct, "y": cy_pct, "calmness": calmness})
    ranked.sort(key=lambda z: z["calmness"], reverse=True)
    return ranked[:3]


def score_frame(
    frame_bgr: np.ndarray,
    prev_bgr: np.ndarray | None,
    next_bgr: np.ndarray | None,
    params: dict[str, Any],
    face_cascade: cv2.CascadeClassifier | None,
) -> tuple[float, dict[str, float], dict[str, Any]] | None:
    """Compute weighted quality score, metric breakdown & spatial anchor metadata."""
    h_orig, w_orig = frame_bgr.shape[:2]
    if h_orig < 120 or w_orig < 160:
        return None

    work_w = 640
    work_h = max(180, int(round(h_orig * (work_w / w_orig))))
    bgr = cv2.resize(frame_bgr, (work_w, work_h), interpolation=cv2.INTER_AREA)
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)

    mean_luma = float(np.mean(gray))
    if mean_luma < params["min_mean_luma"] or mean_luma > params["max_mean_luma"]:
        return None

    # 1. Clean frame check
    p5, p50, p95, p98 = np.percentile(gray, [5, 50, 95, 98])
    spread = float(p95 - p5)
    if spread < 26.0:
        return None
    clean_frame = min(1.0, max(0.0, (spread - 24.0) / 145.0))

    # 2. Sharpness (Laplacian variance across active central area)
    cy0, cy1 = int(work_h * 0.15), int(work_h * 0.85)
    cx0, cx1 = int(work_w * 0.12), int(work_w * 0.88)
    lap_map = cv2.Laplacian(gray, cv2.CV_64F)
    lap_center_var = float(lap_map[cy0:cy1, cx0:cx1].var())
    sharpness = min(1.0, math.log1p(lap_center_var) / math.log1p(650.0))

    # 3. Lighting & highlight glow separation
    highlight_lift = float(p98 - p50)
    shadow_depth = float(p50 - p5)
    lighting = min(
        1.0,
        0.52 * min(1.0, spread / 185.0)
        + 0.28 * min(1.0, highlight_lift / 108.0)
        + 0.20 * min(1.0, shadow_depth / 88.0),
    )

    # 4. Color harmony + optional genre-driven target hue affinity
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    sat_mean = float(np.mean(hsv[:, :, 1])) / 255.0
    sat_score = 1.0 - min(1.0, abs(sat_mean - 0.34) / 0.36)
    b_ch, _g_ch, r_ch = cv2.split(bgr.astype(np.float32))
    temp_split = min(1.0, float(np.percentile(np.abs(r_ch - b_ch), 90)) / 76.0)
    target_hue = params.get("target_hue_deg")
    if target_hue is not None:
        hue_deg = hsv[:, :, 0].astype(np.float32) * 2.0
        dist = np.abs(hue_deg - float(target_hue))
        circ_dist = np.minimum(dist, 360.0 - dist)
        hue_fit = float(np.mean(circ_dist < 42.0))
        color_harmony = 0.42 * sat_score + 0.38 * temp_split + 0.20 * min(1.0, hue_fit * 1.8)
    else:
        color_harmony = 0.52 * sat_score + 0.48 * temp_split

    # 5. Subtitle & text overlay clutter detection
    sb_low, sb_high = params["subtitle_band"]
    y_sb0 = max(0, min(work_h - 10, int(work_h * sb_low)))
    y_sb1 = max(y_sb0 + 8, min(work_h, int(work_h * sb_high)))
    x_sb0, x_sb1 = int(work_w * 0.14), int(work_w * 0.86)
    sub_roi = gray[y_sb0:y_sb1, x_sb0:x_sb1]
    edges_x = cv2.Sobel(sub_roi, cv2.CV_32F, 1, 0, ksize=3)
    bright_mask = (sub_roi > 198).astype(np.float32)
    text_like = float(np.mean((np.abs(edges_x) > 85) & (bright_mask > 0.5)))
    subtitle_cleanliness = max(0.0, min(1.0, 1.0 - (text_like / 0.032)))
    if subtitle_cleanliness < float(params["subtitle_hard_reject_score"]):
        return None

    # 6. Negative space & surface anchor detection
    edges_all = cv2.Canny(gray, 60, 150)
    top_band = float(np.mean(edges_all[: int(work_h * 0.28), :] > 0))
    right_band = float(np.mean(edges_all[:, int(work_w * 0.72) :] > 0))
    negative_space = max(0.0, 1.0 - min(1.0, ((top_band + right_band) * 0.5) / 0.14))
    anchors = detect_surface_anchors(edges_all)

    # 7. Motion stillness / pose calm
    if prev_bgr is not None and next_bgr is not None:
        g_prev = cv2.cvtColor(cv2.resize(prev_bgr, (160, 90)), cv2.COLOR_BGR2GRAY)
        g_curr = cv2.resize(gray, (160, 90))
        g_next = cv2.cvtColor(cv2.resize(next_bgr, (160, 90)), cv2.COLOR_BGR2GRAY)
        motion = 0.5 * (
            float(np.mean(cv2.absdiff(g_curr, g_prev)))
            + float(np.mean(cv2.absdiff(g_curr, g_next)))
        )
        pose_calm = max(0.0, min(1.0, 1.0 - (motion - 2.0) / 18.0))
    else:
        pose_calm = 0.65

    # 8. Subject / face framing scale
    mode = params.get("prefer_shot_mode", "establishing_or_duo")
    face_boxes: list[tuple[int, int, int, int]] = []
    if face_cascade is not None:
        is_env = mode == "environmental_duo"
        detected = face_cascade.detectMultiScale(
            gray,
            scaleFactor=1.10 if is_env else 1.12,
            minNeighbors=4 if is_env else 5,
            minSize=(18, 18) if is_env else (26, 26),
        )
        face_boxes = [(int(x), int(y), int(w), int(h)) for (x, y, w, h) in detected]

    n_faces = len(face_boxes)
    if mode == "establishing_only":
        shot_scale = 1.0 if n_faces == 0 else max(0.2, 0.7 - 0.2 * n_faces)
    elif mode == "duo_focus":
        shot_scale = 1.0 if n_faces == 2 else (0.75 if n_faces == 1 else 0.45)
    elif mode == "environmental_duo":
        if n_faces >= 2:
            max_rel_h = max(fh / work_h for (_, _, _, fh) in face_boxes)
            if 0.05 <= max_rel_h <= 0.25:
                shot_scale = 1.0
            elif max_rel_h <= 0.34:
                shot_scale = 0.72
            else:
                shot_scale = 0.40
        elif n_faces == 1:
            max_rel_h = face_boxes[0][3] / work_h
            shot_scale = 0.58 if 0.05 <= max_rel_h <= 0.24 else 0.38
        else:
            shot_scale = 0.18
    else:
        if n_faces == 0:
            shot_scale = 0.92
        elif n_faces in (1, 2):
            max_rel_h = max(fh / work_h for (_, _, _, fh) in face_boxes)
            shot_scale = 1.0 if 0.08 <= max_rel_h <= 0.42 else 0.68
        else:
            shot_scale = max(0.25, 0.7 - 0.15 * n_faces)

    # 9. Foreground/background depth separation (focus gradient from center to outer edges)
    outer_var = float(
        0.5 * lap_map[: int(work_h * 0.22), :].var()
        + 0.5 * lap_map[:, : int(work_w * 0.15)].var()
    )
    depth_ratio = lap_center_var / max(10.0, outer_var)
    depth_separation = min(1.0, max(0.0, math.log1p(depth_ratio) / math.log1p(3.5)))

    metrics = {
        "sharpness": round(sharpness, 4),
        "clean_frame": round(clean_frame, 4),
        "lighting": round(lighting, 4),
        "color_harmony": round(color_harmony, 4),
        "subtitle_cleanliness": round(subtitle_cleanliness, 4),
        "negative_space": round(negative_space, 4),
        "pose_calm": round(pose_calm, 4),
        "shot_scale": round(shot_scale, 4),
        "depth_separation": round(depth_separation, 4),
    }

    weights = params["weights"]
    total_w = sum(float(weights.get(k, 1.0)) for k in metrics)
    weighted = sum(metrics[k] * float(weights.get(k, 1.0)) for k in metrics)
    score_100 = round(100.0 * weighted / max(0.01, total_w), 2)

    meta = {
        "mean_luma": round(mean_luma, 1),
        "n_faces": n_faces,
        "shot_label": "wide" if n_faces == 0 else ("duo" if n_faces == 2 else ("solo" if n_faces == 1 else "group")),
        "suggested_anchors": anchors,
    }
    return score_100, metrics, meta


def build_contact_sheet(
    items: list[dict[str, Any]],
    out_path: Path,
    cols: int = 4,
) -> None:
    """Pack up to 12-16 candidates on one compact contact sheet to minimize LLM image tokens."""
    if not items:
        return
    thumb_w, thumb_h = 384, 216
    pad = 12
    label_h = 42
    rows = math.ceil(len(items) / cols)
    sheet_w = cols * thumb_w + (cols + 1) * pad
    sheet_h = rows * (thumb_h + label_h) + (rows + 1) * pad

    sheet = Image.new("RGB", (sheet_w, sheet_h), (16, 28, 30))
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default()

    for idx, item in enumerate(items):
        r = idx // cols
        c = idx % cols
        x = pad + c * (thumb_w + pad)
        y = pad + r * (thumb_h + label_h + pad)

        img = Image.open(item["preview_path"]).convert("RGB")
        img.thumbnail((thumb_w, thumb_h), Image.Resampling.LANCZOS)
        ox = x + (thumb_w - img.width) // 2
        oy = y + (thumb_h - img.height) // 2
        sheet.paste(img, (ox, oy))

        m = item["metrics"]
        line1 = f"#{idx + 1} {item['score']:.1f} | {item['episode'][:18]} @ {item['timestamp_fmt']}"
        line2 = f"sub:{m['subtitle_cleanliness']:.2f} clr:{m['color_harmony']:.2f} dep:{m['depth_separation']:.2f}"
        draw.text((x + 3, y + thumb_h + 5), line1, fill=(244, 212, 148), font=font)
        draw.text((x + 3, y + thumb_h + 21), line2, fill=(195, 218, 214), font=font)

    sheet.save(out_path, quality=88)


def fmt_timestamp(sec: float) -> str:
    total = int(round(sec))
    h = total // 3600
    m = (total % 3600) // 60
    s = total % 60
    return f"{h:02d}:{m:02d}:{s:02d}" if h > 0 else f"{m:02d}:{s:02d}"


def filter_videos(videos: list[Path], episodes_arg: str | None) -> list[Path]:
    if not episodes_arg:
        return videos
    tokens = [tok.strip().lower() for tok in episodes_arg.split(",") if tok.strip()]
    if not tokens:
        return videos
    matched: list[Path] = []
    for vid in videos:
        stem = vid.stem.lower()
        nums = set(re.findall(r"\d+", stem))
        if any(tok in stem or tok.lstrip("0") in {n.lstrip("0") for n in nums} for tok in tokens):
            matched.append(vid)
    return matched or videos


def _scan_single_video(
    vid: Path,
    params: dict[str, Any],
    step_sec: float,
) -> list[dict[str, Any]]:
    cap = cv2.VideoCapture(str(vid))
    if not cap.isOpened():
        return []

    duration = probe_video_duration(vid, cap)
    if duration <= 5.0:
        cap.release()
        return []

    fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
    skip_start = float(params["skip_start_sec"])
    skip_end = float(params["skip_end_sec"])
    eff_start = min(skip_start, duration * 0.12) if duration < (skip_start + skip_end + 30) else skip_start
    eff_end = max(eff_start + 1.0, duration - (min(skip_end, duration * 0.12) if duration < (skip_start + skip_end + 30) else skip_end))

    face_cascade = load_face_cascade()
    t = eff_start
    ep_candidates: list[dict[str, Any]] = []
    while t < eff_end:
        frame, prev_f, next_f = read_frame_window(cap, fps, t, 0.18, duration)
        if frame is None:
            t += step_sec
            continue

        scored = score_frame(frame, prev_f, next_f, params, face_cascade)
        if scored is not None:
            score_val, metrics, meta = scored
            dhash = compute_dhash(cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY))
            ok_enc, enc_buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 92])
            if ok_enc:
                ep_candidates.append(
                    {
                        "video_path": str(vid),
                        "episode": vid.stem,
                        "timestamp_sec": round(t, 2),
                        "timestamp_fmt": fmt_timestamp(t),
                        "score": score_val,
                        "metrics": metrics,
                        "meta": meta,
                        "dhash": dhash,
                        "_frame_jpg": enc_buf.tobytes(),
                    }
                )
        t += step_sec

    cap.release()
    ep_candidates.sort(key=lambda x: x["score"], reverse=True)
    return ep_candidates[: max(8, int(params["max_per_episode"]) * 3)]


def cmd_scan(args: argparse.Namespace) -> int:
    input_dir = Path(args.input_dir)
    if not input_dir.exists():
        print(f"Input directory not found: {input_dir}", file=sys.stderr)
        return 1

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    previews_dir = out_dir / "candidates"
    previews_dir.mkdir(exist_ok=True)

    params = load_params(args.params)
    videos = sorted(
        [p for p in input_dir.rglob("*") if p.is_file() and p.suffix.lower() in VIDEO_EXTS],
        key=natural_sort_key,
    )
    videos = filter_videos(videos, args.episodes)
    if args.max_episodes > 0:
        videos = videos[: args.max_episodes]

    if not videos:
        print(f"No video files found in {input_dir}", file=sys.stderr)
        return 1

    raw_candidates: list[dict[str, Any]] = []
    step_sec = max(2.0, float(args.step_sec or params["step_sec"]))
    workers = min(4, len(videos))

    if workers <= 1:
        for idx_v, vid in enumerate(videos, start=1):
            cands = _scan_single_video(vid, params, step_sec)
            raw_candidates.extend(cands)
            print(f"[{idx_v}/{len(videos)}] Scanned {vid.stem[:32]} -> {len(cands)} candidates", flush=True)
    else:
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            fut_map = {pool.submit(_scan_single_video, vid, params, step_sec): vid for vid in videos}
            done_cnt = 0
            for fut in concurrent.futures.as_completed(fut_map):
                done_cnt += 1
                vid = fut_map[fut]
                cands = fut.result()
                raw_candidates.extend(cands)
                print(f"[{done_cnt}/{len(videos)}] Scanned {vid.stem[:32]} -> {len(cands)} candidates", flush=True)

    raw_candidates.sort(key=lambda x: x["score"], reverse=True)
    selected: list[dict[str, Any]] = []
    selected_hashes: list[int] = []
    ep_counts: dict[str, int] = {}
    min_dist = int(params["min_hash_distance"])
    max_per_ep = int(params["max_per_episode"])
    top_n = max(1, int(args.top))

    for cand in raw_candidates:
        ep = cand["episode"]
        if ep_counts.get(ep, 0) >= max_per_ep:
            continue
        if any(hamming_distance(cand["dhash"], prev_hash) < min_dist for prev_hash in selected_hashes):
            continue

        idx = len(selected) + 1
        preview_file = previews_dir / f"cand_{idx:02d}_{cand['episode'][:24]}_{int(cand['timestamp_sec'])}s.jpg"
        preview_file.write_bytes(cand.pop("_frame_jpg"))

        selected_hashes.append(cand["dhash"])
        cand["rank"] = idx
        cand["preview_path"] = str(preview_file)
        cand["dhash"] = hex(cand["dhash"])
        selected.append(cand)
        ep_counts[ep] = ep_counts.get(ep, 0) + 1
        if len(selected) >= top_n:
            break

    for c in raw_candidates:
        c.pop("_frame_jpg", None)

    sheet_path = out_dir / "contact_sheet.jpg"
    build_contact_sheet(selected, sheet_path)

    report = {
        "params": params,
        "videos_scanned": len(videos),
        "candidates": selected,
        "contact_sheet": str(sheet_path),
    }
    report_path = out_dir / "report.json"
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    print(f"Scanned {len(videos)} videos -> {len(selected)} top picks")
    print(f"Contact sheet: {sheet_path}")
    print(f"Report: {report_path}")
    return 0


def cmd_refine(args: argparse.Namespace) -> int:
    report_path = Path(args.report)
    if not report_path.exists():
        print(f"Report file not found: {report_path}", file=sys.stderr)
        return 1

    data = json.loads(report_path.read_text(encoding="utf-8"))
    params = data.get("params", DEFAULT_PARAMS)
    picks = (data.get("candidates") or [])[: max(1, int(args.top))]
    if not picks:
        print("No candidates found in report.", file=sys.stderr)
        return 1

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    exports_dir = out_dir / "exports"
    exports_dir.mkdir(exist_ok=True)

    face_cascade = load_face_cascade()
    window = float(args.window_sec)
    step = max(0.1, float(args.step_sec))

    refined_results: list[dict[str, Any]] = []
    for i, pick in enumerate(picks, start=1):
        vid = Path(pick["video_path"])
        if not vid.exists():
            continue
        cap = cv2.VideoCapture(str(vid))
        if not cap.isOpened():
            continue
        duration = probe_video_duration(vid, cap)
        fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
        center = float(pick["timestamp_sec"])
        start_t = max(0.0, center - window)
        end_t = min(duration - 0.05, center + window)

        seq_start = max(0.0, start_t - 0.22)
        seq_end = min(duration - 0.02, end_t + 0.22)
        cap.set(cv2.CAP_PROP_POS_MSEC, seq_start * 1000.0)
        buffered: list[tuple[float, np.ndarray]] = []
        while True:
            ok, raw_f = cap.read()
            if not ok or raw_f is None:
                break
            cur_sec = (cap.get(cv2.CAP_PROP_POS_MSEC) or 0.0) / 1000.0
            if cur_sec == 0.0 and buffered:
                cur_sec = buffered[-1][0] + (1.0 / max(1.0, fps))
            h_f, w_f = raw_f.shape[:2]
            work_w = 640
            work_h = max(180, int(round(h_f * (work_w / max(1, w_f)))))
            small_f = cv2.resize(raw_f, (work_w, work_h), interpolation=cv2.INTER_AREA)
            buffered.append((cur_sec, small_f))
            if cur_sec > seq_end:
                break
        cap.release()

        def _nearest_frame(target_sec: float) -> np.ndarray | None:
            if not buffered:
                return None
            idx_b = min(range(len(buffered)), key=lambda k: abs(buffered[k][0] - target_sec))
            if abs(buffered[idx_b][0] - target_sec) > 0.25:
                return None
            return buffered[idx_b][1]

        best: dict[str, Any] | None = None
        t = start_t
        while t <= end_t:
            frame = _nearest_frame(t)
            if frame is None:
                t += step
                continue
            prev_f = _nearest_frame(max(0.0, t - 0.16))
            next_f = _nearest_frame(min(duration - 0.05, t + 0.16))
            scored = score_frame(frame, prev_f, next_f, params, face_cascade)
            if scored is not None:
                sc, metrics, meta = scored
                if best is None or sc > best["score"]:
                    best = {
                        "video_path": str(vid),
                        "episode": vid.stem,
                        "timestamp_sec": round(t, 3),
                        "timestamp_fmt": fmt_timestamp(t),
                        "score": sc,
                        "metrics": metrics,
                        "meta": meta,
                    }
            t += step

        chosen = best or pick
        export_file = exports_dir / f"export_{i:02d}_{vid.stem[:24]}_{chosen['timestamp_sec']:.2f}s.png"
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-v",
                "error",
                "-ss",
                f"{chosen['timestamp_sec']:.3f}",
                "-i",
                str(vid),
                "-frames:v",
                "1",
                str(export_file),
            ],
            check=False,
        )
        if export_file.exists():
            chosen["preview_path"] = str(export_file)
            chosen["export_path"] = str(export_file)
            chosen["rank"] = i
            refined_results.append(chosen)

    sheet_path = out_dir / "refine_sheet.jpg"
    build_contact_sheet(refined_results, sheet_path)
    out_report = out_dir / "refined_report.json"
    out_report.write_text(
        json.dumps({"params": params, "refined": refined_results, "refine_sheet": str(sheet_path)}, indent=2),
        encoding="utf-8",
    )

    print(f"Refined {len(refined_results)} stills -> {exports_dir}")
    print(f"Refine contact sheet: {sheet_path}")
    return 0


def cmd_save_preset(args: argparse.Namespace) -> int:
    src = Path(args.params)
    if not src.exists():
        print(f"Params file not found: {src}", file=sys.stderr)
        return 1
    cfg = load_params(str(src))
    slug = re.sub(r"[^a-z0-9_-]+", "_", args.name.lower()).strip("_") or "preset"
    cfg["name"] = slug
    EXAMPLES_DIR.mkdir(parents=True, exist_ok=True)
    dest = EXAMPLES_DIR / f"{slug}.json"
    dest.write_text(json.dumps(cfg, indent=2), encoding="utf-8")
    print(f"Saved preset -> {dest}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Iterative C-drama frame curation tool")
    sub = parser.add_subparsers(dest="command", required=True)

    p_scan = sub.add_parser("scan", help="Coarse sweep episodes and generate scored contact sheet")
    p_scan.add_argument("--input-dir", required=True, help="Folder containing drama video files")
    p_scan.add_argument("--episodes", default=None, help="Comma-separated episode numbers/tokens (e.g. 01,04,19)")
    p_scan.add_argument("--params", default=None, help="JSON parameters/weights override")
    p_scan.add_argument("--out-dir", required=True, help="Output folder for previews and report.json")
    p_scan.add_argument("--step-sec", type=float, default=None, help="Coarse sampling interval seconds")
    p_scan.add_argument("--top", type=int, default=12, help="Number of diverse top picks")
    p_scan.add_argument("--max-episodes", type=int, default=0, help="Optional cap on episodes scanned")

    p_ref = sub.add_parser("refine", help="Micro-window refine around winning timestamps + lossless export")
    p_ref.add_argument("--report", required=True, help="Path to scan report.json")
    p_ref.add_argument("--out-dir", required=True, help="Output folder for lossless PNGs and sheet")
    p_ref.add_argument("--top", type=int, default=8, help="How many report candidates to refine")
    p_ref.add_argument("--window-sec", type=float, default=4.0, help="Search +/- window around candidate")
    p_ref.add_argument("--step-sec", type=float, default=0.25, help="Micro-step seconds")

    p_save = sub.add_parser("save-preset", help="Persist tuned parameter preset back into the skill")
    p_save.add_argument("--params", required=True, help="Path to tuned params JSON")
    p_save.add_argument("--name", required=True, help="Preset name (saved to examples/<name>.json)")

    args = parser.parse_args()
    if args.command == "scan":
        return cmd_scan(args)
    if args.command == "refine":
        return cmd_refine(args)
    return cmd_save_preset(args)


if __name__ == "__main__":
    raise SystemExit(main())
