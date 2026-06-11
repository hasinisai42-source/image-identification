import os
import io
import base64
import requests
import logging
from flask import Flask, request, jsonify, send_from_directory, make_response
from PIL import Image
from dotenv import load_dotenv
import groq_helper

load_dotenv()
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = Flask(__name__, static_folder='static', static_url_path='')
app.config['SEND_FILE_MAX_AGE_DEFAULT'] = 0


@app.after_request
def no_cache(response):
    response.headers['Cache-Control'] = 'no-store, no-cache, must-revalidate, max-age=0'
    response.headers['Pragma'] = 'no-cache'
    return response


def get_api_key():
    return request.headers.get("X-API-Key", "").strip() or os.getenv("GROQ_API_KEY", "")


def preprocess(image_bytes):
    img = Image.open(io.BytesIO(image_bytes))
    if img.mode != 'RGB':
        img = img.convert('RGB')
    img.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=85)
    return buf.getvalue()


@app.route('/')
def index():
    return send_from_directory(app.static_folder, 'index.html')


@app.route('/api/classify', methods=['POST'])
def classify():
    api_key = get_api_key()
    if not api_key:
        return jsonify({"error": "No Groq API key found. Add it to your .env file."}), 401

    image_bytes = None

    if 'image' in request.files:
        image_bytes = request.files['image'].read()
        logger.info(f"File upload: {request.files['image'].filename}")

    elif request.is_json and request.json:
        data = request.json
        if 'image_base64' in data:
            b64 = data['image_base64']
            if ',' in b64:
                b64 = b64.split(',')[1]
            image_bytes = base64.b64decode(b64)
            logger.info("Base64 image received")
        elif 'image_url' in data:
            try:
                resp = requests.get(data['image_url'], timeout=15)
                resp.raise_for_status()
                image_bytes = resp.content
                logger.info(f"URL image downloaded: {data['image_url']}")
            except Exception as e:
                return jsonify({"error": f"Could not download image from URL: {e}"}), 400

    if not image_bytes:
        return jsonify({"error": "No image provided."}), 400

    try:
        processed = preprocess(image_bytes)
        result = groq_helper.classify_image(processed, api_key)
        logger.info(f"Classified: {result.get('detected_entity')} @ {result.get('confidence_score')}")
        return jsonify({"success": True, "result": result})
    except Exception as e:
        logger.error(f"Classification error: {e}")
        return jsonify({"error": str(e)}), 500


if __name__ == '__main__':
    logger.info(f"Vision model: {groq_helper.VISION_MODEL}")
    logger.info(f"API key loaded: {bool(os.getenv('GROQ_API_KEY'))}")
    app.run(host='0.0.0.0', port=5000, debug=False, use_reloader=False)
