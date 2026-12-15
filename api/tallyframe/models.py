import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Literal

ModelId = Literal["everyday", "broad", "describe"]
Detail = Literal["standard", "high"]

CATALOG_DIR = Path(__file__).parent / "catalog"
MAX_PROMPTS = 10
MAX_PROMPT_LENGTH = 60
MAX_CLASSES = 200


@dataclass(frozen=True)
class ModelInfo:
    id: ModelId
    name: str
    summary: str


MODELS: dict[str, ModelInfo] = {
    "everyday": ModelInfo(
        id="everyday",
        name="Everyday objects",
        summary="People, vehicles, animals and 70 other common things.",
    ),
    "broad": ModelInfo(
        id="broad",
        name="Broad catalog",
        summary="Over 4,500 object types. Pick the ones you need.",
    ),
    "describe": ModelInfo(
        id="describe",
        name="Describe it",
        summary="Type what to look for, like \"red car\" or \"shopping cart\".",
    ),
}


@lru_cache
def catalog(model: str) -> tuple[str, ...]:
    if model not in ("everyday", "broad"):
        return ()
    return tuple(json.loads((CATALOG_DIR / f"{model}.json").read_text()))


@lru_cache
def catalog_lookup(model: str) -> dict[str, str]:
    return {name.lower(): name for name in catalog(model)}


@dataclass(frozen=True)
class JobSettings:
    model: ModelId
    classes: tuple[str, ...]
    prompts: tuple[str, ...]
    detail: Detail

    def to_json(self) -> dict:
        return {
            "model": self.model,
            "classes": list(self.classes),
            "prompts": list(self.prompts),
            "detail": self.detail,
        }


class SettingsError(ValueError):
    pass


def parse_settings(raw: dict) -> JobSettings:
    model = raw.get("model")
    if model not in MODELS:
        raise SettingsError("Choose what to count.")
    detail = raw.get("detail", "standard")
    if detail not in ("standard", "high"):
        raise SettingsError("Detail must be standard or high.")
    classes_raw = raw.get("classes") or []
    prompts_raw = raw.get("prompts") or []
    if not isinstance(classes_raw, list) or not isinstance(prompts_raw, list):
        raise SettingsError("Classes and prompts must be lists.")
    classes: tuple[str, ...] = ()
    prompts: tuple[str, ...] = ()
    if model in ("everyday", "broad"):
        seen: list[str] = []
        known = catalog_lookup(model)
        for item in classes_raw:
            name = known.get(str(item).strip().lower())
            if name is None:
                raise SettingsError(f"Unknown object type: {item}")
            if name not in seen:
                seen.append(name)
        if len(seen) > MAX_CLASSES:
            raise SettingsError(f"Pick at most {MAX_CLASSES} types.")
        classes = tuple(seen)
    else:
        cleaned: list[str] = []
        for item in prompts_raw:
            text = " ".join(str(item).split())
            if not text:
                continue
            if len(text) > MAX_PROMPT_LENGTH:
                raise SettingsError(f"Keep each description under {MAX_PROMPT_LENGTH} characters.")
            if text.lower() not in (c.lower() for c in cleaned):
                cleaned.append(text)
        if not cleaned:
            raise SettingsError("Describe at least one thing to count.")
        if len(cleaned) > MAX_PROMPTS:
            raise SettingsError(f"Use at most {MAX_PROMPTS} descriptions.")
        prompts = tuple(cleaned)
    return JobSettings(model=model, classes=classes, prompts=prompts, detail=detail)


def label_names(settings: JobSettings) -> tuple[str, ...]:
    if settings.model == "describe":
        return settings.prompts
    if settings.classes:
        return settings.classes
    return catalog(settings.model)
