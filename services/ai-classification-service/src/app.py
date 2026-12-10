import os
import io
import logging
from contextlib import asynccontextmanager
from typing import Optional, List
from fastapi import FastAPI, HTTPException, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from PIL import Image

from .classifier import classifier_instance, DEFAULT_ART_STYLES
from .detector import detector_instance

MAX_UPLOAD_BYTES = 8_000_000  # artwork uploads are capped at 5 MB by the gateway; this is only a safety net
MAX_PROMPT_CHARS = 4000

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("ai-classification-service")

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: Load the models
    logger.info("Initializing AI Art Classification model...")
    try:
        classifier_instance.load_model()
    except Exception as e:
        logger.error(f"Error initializing model on startup: {e}")
    logger.info("Initializing AI-image detector...")
    try:
        detector_instance.load_model()
    except Exception as e:
        logger.error(f"Error initializing detector on startup: {e}")
    yield
    logger.info("Shutting down AI Art Classification service...")

app = FastAPI(
    title="Atelier AI Art Classification Service",
    description="Microservice for classifying artwork styles, dominant colors, and dimensions.",
    version="1.0.0",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class ClassifyUrlRequest(BaseModel):
    imageUrl: Optional[str] = None
    imagePath: Optional[str] = None
    topK: Optional[int] = 3

class StyleScore(BaseModel):
    style: str
    confidence: float

class ClassificationResponse(BaseModel):
    primaryStyle: str
    topStyles: List[StyleScore]
    detectedStyles: List[str]
    dominantColors: List[str]
    orientation: str
    width: int
    height: int

@app.get("/health")
def health_check():
    return {
        "status": "ok" if classifier_instance.is_ready else "loading",
        "service": "ai-classification-service",
        "version": "v1",
        "modelReady": classifier_instance.is_ready,
        "detectorReady": detector_instance.is_ready,
        "detectorModel": detector_instance.model_name,
        "styleModelReady": classifier_instance.style_model.is_ready,
        "device": classifier_instance.device
    }

class DetectionResponse(BaseModel):
    aiProbability: float
    label: str
    model: str

class PromptMatchResponse(BaseModel):
    similarity: float
    score: float

async def read_image(file: UploadFile) -> Image.Image:
    contents = await file.read()
    if not contents or len(contents) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=400, detail="Image must be between 1 byte and 8 MB.")
    try:
        return Image.open(io.BytesIO(contents)).convert("RGB")
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid image file: {str(e)}")

@app.post("/v1/detect-ai", response_model=DetectionResponse)
async def detect_ai(file: UploadFile = File(...)):
    """Probability that an uploaded image is AI-generated. Upload only: no URL fetching, so nothing to abuse for SSRF."""
    if not detector_instance.is_ready:
        try:
            detector_instance.load_model()
        except Exception as e:
            raise HTTPException(status_code=503, detail=f"Detector not ready: {str(e)}")
    image = await read_image(file)
    try:
        return detector_instance.detect(image)
    except Exception as e:
        logger.error(f"AI detection failed: {e}")
        raise HTTPException(status_code=500, detail=f"Detection failed: {str(e)}")

@app.post("/v1/prompt-match", response_model=PromptMatchResponse)
async def prompt_match(file: UploadFile = File(...), prompt: str = Form(...), distractors: str = Form("")):
    """How well the artist's prompt describes the image (a rank against other descriptions, not proof it generated it)."""
    prompt = prompt.strip()
    if not prompt or len(prompt) > MAX_PROMPT_CHARS:
        raise HTTPException(status_code=400, detail=f"Prompt must be 1-{MAX_PROMPT_CHARS} characters.")
    if not classifier_instance.is_ready:
        try:
            classifier_instance.load_model()
        except Exception as e:
            raise HTTPException(status_code=503, detail=f"Model not ready: {str(e)}")
    image = await read_image(file)
    # Distractors arrive as one newline-separated field; blank lines are ignored.
    extra = [line.strip() for line in distractors.splitlines() if line.strip()]
    try:
        return classifier_instance.prompt_match(image, prompt, extra)
    except Exception as e:
        logger.error(f"Prompt match failed: {e}")
        raise HTTPException(status_code=500, detail=f"Prompt match failed: {str(e)}")

@app.post("/v1/classify-style")
async def classify_style(file: UploadFile = File(...)):
    """The most likely art movements, genres and artwork types of an uploaded picture, as suggestions the artist may ignore."""
    if not classifier_instance.is_ready:
        try:
            classifier_instance.load_model()
        except Exception as e:
            raise HTTPException(status_code=503, detail=f"Model not ready: {str(e)}")
    image = await read_image(file)
    try:
        return classifier_instance.classify_style(image)
    except Exception as e:
        logger.error(f"Style classification failed: {e}")
        raise HTTPException(status_code=500, detail=f"Style classification failed: {str(e)}")

@app.post("/v1/embed")
async def embed(file: UploadFile = File(...)):
    """Image vector used by the recommendation service to find look-alike artworks."""
    if not classifier_instance.is_ready:
        try:
            classifier_instance.load_model()
        except Exception as e:
            raise HTTPException(status_code=503, detail=f"Model not ready: {str(e)}")
    image = await read_image(file)
    try:
        return classifier_instance.embed(image)
    except Exception as e:
        logger.error(f"Embedding failed: {e}")
        raise HTTPException(status_code=500, detail=f"Embedding failed: {str(e)}")

@app.get("/v1/styles")
def list_styles():
    return {
        "styles": DEFAULT_ART_STYLES,
        "total": len(DEFAULT_ART_STYLES)
    }

@app.post("/v1/classify", response_model=ClassificationResponse)
async def classify_artwork(payload: ClassifyUrlRequest):
    if not payload.imageUrl and not payload.imagePath:
        raise HTTPException(status_code=400, detail="Either 'imageUrl' or 'imagePath' must be provided.")

    if not classifier_instance.is_ready:
        # Attempt on-demand load if not ready yet
        try:
            classifier_instance.load_model()
        except Exception as e:
            raise HTTPException(status_code=503, detail=f"Model not ready: {str(e)}")

    source = payload.imageUrl or payload.imagePath
    try:
        image = classifier_instance.load_image_from_source(source)
    except Exception as e:
        logger.warning(f"Failed to load image from {source}: {e}")
        raise HTTPException(status_code=400, detail=f"Failed to fetch or open image: {str(e)}")

    try:
        results = classifier_instance.classify(image, top_k=payload.topK or 3)
        return results
    except Exception as e:
        logger.error(f"Classification failed: {e}")
        raise HTTPException(status_code=500, detail=f"Classification failed: {str(e)}")

@app.post("/v1/classify-upload", response_model=ClassificationResponse)
async def classify_upload(file: UploadFile = File(...), topK: int = Form(3)):
    if not classifier_instance.is_ready:
        try:
            classifier_instance.load_model()
        except Exception as e:
            raise HTTPException(status_code=503, detail=f"Model not ready: {str(e)}")

    try:
        contents = await file.read()
        image = Image.open(io.BytesIO(contents)).convert("RGB")
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid image file: {str(e)}")

    try:
        results = classifier_instance.classify(image, top_k=topK)
        return results
    except Exception as e:
        logger.error(f"Classification failed: {e}")
        raise HTTPException(status_code=500, detail=f"Classification failed: {str(e)}")
