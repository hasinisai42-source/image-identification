import base64
import json
import logging
from groq import Groq

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

VISION_MODEL = "meta-llama/llama-4-scout-17b-16e-instruct"


def classify_image(image_bytes: bytes, api_key: str) -> dict:
    client = Groq(api_key=api_key)
    b64 = base64.b64encode(image_bytes).decode('utf-8')
    image_url = f"data:image/jpeg;base64,{b64}"

    prompt = (
        "Analyze this image carefully and identify the main subject.\n"
        "Return ONLY a raw JSON object — no markdown, no code blocks:\n"
        "{\n"
        "  \"detected_entity\": \"<specific name, e.g. Golden Retriever, Laptop, Sunflower>\",\n"
        "  \"category\": \"<broad type, e.g. Dog, Cat, Bird, Vehicle, Plant, Food, Person, Object>\",\n"
        "  \"is_animal\": true or false,\n"
        "  \"confidence_score\": <0.0 to 1.0>,\n"
        "  \"alternatives\": [\"<second guess>\", \"<third guess>\"],\n"
        "  \"description\": \"<one sentence visual description of what you see>\"\n"
        "}"
    )

    response = client.chat.completions.create(
        model=VISION_MODEL,
        messages=[{
            "role": "user",
            "content": [
                {"type": "text", "text": prompt},
                {"type": "image_url", "image_url": {"url": image_url}}
            ]
        }],
        response_format={"type": "json_object"},
        temperature=0.1,
        max_tokens=300
    )

    raw = response.choices[0].message.content
    logger.info(f"Vision response: {raw}")
    parsed = json.loads(raw)

    # Sometimes the model wraps results in a nested key like
    # {"classification": {...}} or {"result": {...}} — unwrap if needed.
    if isinstance(parsed, dict) and 'detected_entity' not in parsed:
        # Look for a nested dict value that has the expected fields
        for v in parsed.values():
            if isinstance(v, dict) and 'detected_entity' in v:
                logger.info("Unwrapping nested JSON key from model response")
                parsed = v
                break

    # Ensure required keys exist with fallbacks
    parsed.setdefault('detected_entity', 'Unknown')
    parsed.setdefault('category', 'Unknown')
    parsed.setdefault('is_animal', False)
    parsed.setdefault('confidence_score', 0.5)
    parsed.setdefault('alternatives', [])
    parsed.setdefault('description', '')

    return parsed
