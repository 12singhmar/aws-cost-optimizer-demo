# Online demo: fake AWS (moto) and the API in one process. Used on Render.
# Test mode only. Never give this server a real AWS login: the page has no sign-in.
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent))

os.environ["AWS_ACCESS_KEY_ID"] = "test"
os.environ["AWS_SECRET_ACCESS_KEY"] = "test"
os.environ["AWS_ENDPOINT_URL"] = "http://127.0.0.1:5000"
os.environ.setdefault("GUARD_MINUTES", "2")
os.environ.pop("AWS_PROFILE", None)

import fake_aws  # noqa: E402
import uvicorn  # noqa: E402
from moto.server import ThreadedMotoServer  # noqa: E402

fake_aws.remove_old_fake_scans()
ThreadedMotoServer(port=5000).start()
fake_aws.fill()
uvicorn.run("app.main:app", host="0.0.0.0", port=int(os.environ.get("PORT", "8000")))
