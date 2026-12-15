import json
import os
import sys
from dataclasses import dataclass, field, replace
from functools import lru_cache
from pathlib import Path

from .config import get_settings

CATALOG_DIR = Path(__file__).parent / "catalogs"
MAX_PROMPTS = 20
MAX_PROMPT_LENGTH = 60


@dataclass(frozen=True)
class ModelSpec:
    id: str
    name: str
    description: str
    kind: str
    weights: str
    min_plan: str
    minute_multiplier: float = 1.0
    classes: tuple[str, ...] = field(default_factory=tuple)
    default_classes: tuple[str, ...] = field(default_factory=tuple)
    narrow_weights: str = ""
    narrow_max_classes: int = 0
    narrow_multiplier: float = 1.0

    def is_narrowed(self, classes: tuple[str, ...] | list[str]) -> bool:
        return bool(self.narrow_weights) and 0 < len(classes) <= self.narrow_max_classes

    def multiplier_for(self, classes: tuple[str, ...] | list[str]) -> float:
        return self.narrow_multiplier if self.is_narrowed(classes) else self.minute_multiplier

    def runtime(self, classes: tuple[str, ...], prompts: tuple[str, ...]) -> tuple["ModelSpec", tuple[str, ...]]:
        if self.is_narrowed(classes):
            return replace(self, id=f"{self.id}:narrow", kind="prompt", weights=self.narrow_weights), tuple(classes)
        return self, prompts

    def public(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "description": self.description,
            "kind": self.kind,
            "min_plan": self.min_plan,
            "minute_multiplier": self.minute_multiplier,
            "narrow_max_classes": self.narrow_max_classes if self.narrow_weights else 0,
            "narrow_multiplier": self.narrow_multiplier,
            "class_count": len(self.classes),
            "default_classes": list(self.default_classes),
        }


def _catalog(name: str) -> tuple[str, ...]:
    return tuple(json.loads((CATALOG_DIR / f"{name}.json").read_text()))


def _builtin_specs() -> list[ModelSpec]:
    return [
        ModelSpec(
            id="everyday",
            name="Everyday objects",
            description="People, vehicles, animals and 70+ common things. Fast and accurate.",
            kind="fixed",
            weights=os.environ.get("WEIGHTS_EVERYDAY", "yolo11s.pt"),
            min_plan="free",
            classes=_catalog("everyday"),
            default_classes=("person", "car", "truck", "bus", "bicycle", "motorcycle", "dog", "cat"),
        ),
        ModelSpec(
            id="broad",
            name="Broad catalog",
            description="Pick from more than 4,500 object types, from abacus to zucchini. Choosing up to 20 types runs at the normal rate.",
            kind="fixed",
            weights=os.environ.get("WEIGHTS_BROAD", "yoloe-11s-seg-pf.pt"),
            min_plan="starter",
            minute_multiplier=float(os.environ.get("BROAD_MINUTE_MULTIPLIER", "2")),
            classes=_catalog("broad"),
            default_classes=("person", "car", "dog", "cat", "bird"),
            narrow_weights=os.environ.get("WEIGHTS_DESCRIBE", "yoloe-11s-seg.pt"),
            narrow_max_classes=int(os.environ.get("BROAD_NARROW_MAX_CLASSES", "20")),
            narrow_multiplier=float(os.environ.get("BROAD_NARROW_MINUTE_MULTIPLIER", "1")),
        ),
        ModelSpec(
            id="describe",
            name="Describe it",
            description="Type what you want counted, like \"red car\" or \"shopping cart\".",
            kind="prompt",
            weights=os.environ.get("WEIGHTS_DESCRIBE", "yoloe-11s-seg.pt"),
            min_plan="starter",
            minute_multiplier=float(os.environ.get("DESCRIBE_MINUTE_MULTIPLIER", "1")),
        ),
    ]


def _custom_specs() -> list[ModelSpec]:
    path = get_settings().models_dir / "registry.json"
    if not path.exists():
        return []
    specs = []
    for entry in json.loads(path.read_text()):
        classes = tuple(entry["classes"])
        specs.append(
            ModelSpec(
                id=entry["id"],
                name=entry["name"],
                description=entry.get("description", ""),
                kind="fixed",
                weights=entry["weights"],
                min_plan=entry.get("min_plan", "starter"),
                minute_multiplier=float(entry.get("minute_multiplier", 1.0)),
                classes=classes,
                default_classes=tuple(entry.get("default_classes", classes[:8])),
            )
        )
    return specs


@lru_cache(maxsize=1)
def all_models() -> dict[str, ModelSpec]:
    specs = _builtin_specs() + _custom_specs()
    return {spec.id: spec for spec in specs}


def get_model(model_id: str) -> ModelSpec | None:
    return all_models().get(model_id)


def weights_path(spec: ModelSpec) -> str:
    candidate = Path(spec.weights)
    if candidate.is_absolute():
        return str(candidate)
    return str(get_settings().models_dir / spec.weights)


def clean_prompts(prompts: list[str]) -> list[str]:
    seen: dict[str, None] = {}
    for raw in prompts:
        text = " ".join(raw.strip().split())[:MAX_PROMPT_LENGTH]
        if text and text.lower() not in (key.lower() for key in seen):
            seen[text] = None
    return list(seen)[:MAX_PROMPTS]


def download_all() -> None:
    from ultralytics import YOLO, YOLOE

    models_dir = get_settings().models_dir
    models_dir.mkdir(parents=True, exist_ok=True)
    os.chdir(models_dir)
    for spec in all_models().values():
        target = Path(weights_path(spec))
        if target.exists():
            print(f"ok {target.name}")
            continue
        loader = YOLOE if spec.weights.startswith("yoloe") else YOLO
        model = loader(target.name)
        if spec.kind == "prompt":
            model.set_classes(["person"], model.get_text_pe(["person"]))
        print(f"downloaded {target.name}")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "download":
        download_all()
    else:
        print(json.dumps([spec.public() for spec in all_models().values()], indent=2))
