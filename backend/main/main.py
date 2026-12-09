import os
import sys

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Lets "python main/main.py" import the feature folders next to this one.
sys.path.insert(0, BASE_DIR)

import uvicorn  # noqa: E402
from dotenv import load_dotenv  # noqa: E402
from fastapi import FastAPI  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402

load_dotenv(os.path.join(BASE_DIR, ".env"))

from admin_management.main import router as admin_management_router  # noqa: E402
from business_setup.main import router as business_setup_router  # noqa: E402
from validation.main import router as validation_router  # noqa: E402

app = FastAPI(title="MemCOT API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(admin_management_router, prefix="/api/v1")
app.include_router(business_setup_router, prefix="/api/v1")
app.include_router(validation_router, prefix="/api/v1")

if __name__ == "__main__":
    uvicorn.run(app, host=os.getenv("API_HOST", "127.0.0.1"), port=int(os.getenv("API_PORT", "8001")))
