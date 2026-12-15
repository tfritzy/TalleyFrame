import logging

from .app import create_app
from .config import get_settings
from .db import migrate

logging.basicConfig(level=logging.INFO)

if get_settings().is_dev:
    migrate()

app = create_app()
