from __future__ import annotations

import numpy as np
import torch
from PIL import Image
from torchvision.ops import batched_nms, box_iou

OWL = "google/owlv2-base-patch16-ensemble"
OWL_QUERIES = ["a photo of a car", "a photo of a van", "a photo of a pickup truck", "a photo of a truck", "a photo of a bus", "a photo of a person", "a photo of a motorcycle", "a photo of a bicycle"]
OWL_CLASSES = ["car", "car", "truck", "truck", "bus", "person", "motorcycle", "bicycle"]
VEHICLES = {"car", "truck", "bus"}
YOLO_TILE, YOLO_STRIDE, YOLO_CONF = 1280, 1024, 0.15
OWL_TILE, OWL_STRIDE, OWL_CONF = 960, 800, 0.1
EDGE = 4


def tile_origins(length: int, tile: int, stride: int) -> list[int]:
    if length <= tile:
        return [0]
    origins = list(range(0, length - tile, stride))
    origins.append(length - tile)
    return origins


def tiles(img: np.ndarray, tile: int, stride: int) -> list[tuple[int, int, np.ndarray]]:
    h, w = img.shape[:2]
    out = []
    for y in tile_origins(h, tile, stride):
        for x in tile_origins(w, tile, stride):
            crop = img[y : y + tile, x : x + tile]
            if crop.shape[0] < tile or crop.shape[1] < tile:
                padded = np.full((tile, tile, 3), 114, dtype=np.uint8)
                padded[: crop.shape[0], : crop.shape[1]] = crop
                crop = padded
            out.append((x, y, crop))
    return out


def cut_by_tile_edge(box: np.ndarray, x: int, y: int, tile: int, w: int, h: int) -> bool:
    x1, y1, x2, y2 = box
    if x > 0 and x1 < EDGE:
        return True
    if y > 0 and y1 < EDGE:
        return True
    if x + tile < w and x2 > tile - EDGE:
        return True
    if y + tile < h and y2 > tile - EDGE:
        return True
    return False


class Teacher:
    def __init__(self, yolo_path: str = "/models/yolo11m.pt", owl_cache: str = "/models/hf") -> None:
        from transformers import Owlv2ForObjectDetection, Owlv2Processor
        from ultralytics import YOLO

        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        self.yolo = YOLO(yolo_path)
        self.names = self.yolo.names
        self.processor = Owlv2Processor.from_pretrained(OWL, cache_dir=owl_cache)
        self.owl = Owlv2ForObjectDetection.from_pretrained(OWL, cache_dir=owl_cache).to(self.device).eval()
        with torch.no_grad():
            text = self.processor(text=[OWL_QUERIES], return_tensors="pt").to(self.device)
            self.text = text

    def yolo_boxes(self, img: np.ndarray, tiled: bool) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
        h, w = img.shape[:2]
        boxes, scores, classes = [], [], []
        full = self.yolo.predict(np.ascontiguousarray(img[:, :, ::-1]), imgsz=1280 if not tiled else 1920, conf=YOLO_CONF, verbose=False, device=self.device)[0].boxes
        boxes.append(full.xyxy.cpu())
        scores.append(full.conf.cpu())
        classes.append(full.cls.cpu().long())
        if tiled:
            parts = tiles(img, YOLO_TILE, YOLO_STRIDE)
            for i in range(0, len(parts), 8):
                chunk = parts[i : i + 8]
                results = self.yolo.predict([np.ascontiguousarray(c[:, :, ::-1]) for _, _, c in chunk], imgsz=YOLO_TILE, conf=YOLO_CONF, verbose=False, device=self.device)
                for (x, y, _), r in zip(chunk, results):
                    b = r.boxes.xyxy.cpu().numpy()
                    keep = [j for j in range(len(b)) if not cut_by_tile_edge(b[j], x, y, YOLO_TILE, w, h)]
                    if not keep:
                        continue
                    kb = torch.tensor(b[keep]) + torch.tensor([x, y, x, y], dtype=torch.float32)
                    boxes.append(kb)
                    scores.append(r.boxes.conf.cpu()[keep])
                    classes.append(r.boxes.cls.cpu().long()[keep])
        b, s, c = torch.cat(boxes), torch.cat(scores), torch.cat(classes)
        b[:, [0, 2]] = b[:, [0, 2]].clamp(0, w)
        b[:, [1, 3]] = b[:, [1, 3]].clamp(0, h)
        keep = batched_nms(b, s, c, 0.5)
        return b[keep], s[keep], c[keep]

    @torch.no_grad()
    def owl_boxes(self, img: np.ndarray) -> tuple[torch.Tensor, torch.Tensor, list[str]]:
        h, w = img.shape[:2]
        boxes, scores, labels = [], [], []
        parts = tiles(img, OWL_TILE, OWL_STRIDE)
        for i in range(0, len(parts), 8):
            chunk = parts[i : i + 8]
            pixels = self.processor.image_processor([Image.fromarray(c) for _, _, c in chunk], return_tensors="pt").pixel_values.to(self.device)
            n = len(chunk)
            outputs = self.owl(
                input_ids=self.text["input_ids"].repeat(n, 1),
                attention_mask=self.text["attention_mask"].repeat(n, 1),
                pixel_values=pixels,
            )
            results = self.processor.image_processor.post_process_object_detection(outputs=outputs, threshold=OWL_CONF, target_sizes=[(OWL_TILE, OWL_TILE)] * n)
            for (x, y, _), r in zip(chunk, results):
                b = r["boxes"].cpu().numpy()
                for j in range(len(b)):
                    if cut_by_tile_edge(b[j], x, y, OWL_TILE, w, h):
                        continue
                    area = (b[j][2] - b[j][0]) * (b[j][3] - b[j][1])
                    if area > 0.5 * OWL_TILE * OWL_TILE:
                        continue
                    boxes.append(torch.tensor(b[j]) + torch.tensor([x, y, x, y], dtype=torch.float32))
                    scores.append(float(r["scores"][j]))
                    labels.append(OWL_CLASSES[int(r["labels"][j])])
        if not boxes:
            return torch.zeros((0, 4)), torch.zeros(0), []
        b = torch.stack(boxes)
        b[:, [0, 2]] = b[:, [0, 2]].clamp(0, w)
        b[:, [1, 3]] = b[:, [1, 3]].clamp(0, h)
        s = torch.tensor(scores)
        group = torch.tensor([0 if lab in VEHICLES else 1 + OWL_CLASSES.index(lab) for lab in labels])
        keep = batched_nms(b, s, group, 0.5)
        return b[keep], s[keep], [labels[k] for k in keep.tolist()]

    def label(self, image: Image.Image, kind: str) -> list[list]:
        img = np.asarray(image.convert("RGB"))
        h, w = img.shape[:2]
        if kind == "ground":
            yb, ys, yc = self.yolo_boxes(img, tiled=False)
            return [self.row(self.names[int(c)], b, float(s), 0.0, w, h) for b, s, c in zip(yb, ys, yc)]
        yb, ys, yc = self.yolo_boxes(img, tiled=True)
        ob, os_, ol = self.owl_boxes(img)
        rows = [[self.names[int(c)], b, float(s), 0.0] for b, s, c in zip(yb, ys, yc)]
        if len(ob) and len(yb):
            iou = box_iou(ob, yb)
            for i in range(len(ob)):
                best, j = iou[i].max(0)
                j = int(j)
                same = rows[j][0] == ol[i] or (rows[j][0] in VEHICLES and ol[i] in VEHICLES)
                if float(best) >= 0.4 and same:
                    rows[j][3] = max(rows[j][3], float(os_[i]))
                else:
                    rows.append([ol[i], ob[i], 0.0, float(os_[i])])
        else:
            rows.extend([ol[i], ob[i], 0.0, float(os_[i])] for i in range(len(ob)))
        return [self.row(name, b, ys_, os2, w, h) for name, b, ys_, os2 in rows if b[2] - b[0] >= 3 and b[3] - b[1] >= 3]

    @staticmethod
    def row(name: str, box: torch.Tensor, yolo: float, owl: float, w: int, h: int) -> list:
        x1, y1, x2, y2 = [float(v) for v in box]
        return [name, round(x1 / w, 5), round(y1 / h, 5), round(x2 / w, 5), round(y2 / h, 5), round(yolo, 3), round(owl, 3)]
