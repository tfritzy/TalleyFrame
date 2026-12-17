import logging

from .app import create_app
from .db import migrate

logging.basicConfig(level=logging.INFO)

logging.getLogger(__name__).info("Migrations applied: %s", migrate() or "none")

app = create_app()
