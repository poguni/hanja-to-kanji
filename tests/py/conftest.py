import sys
from pathlib import Path

# tools/의 스크립트를 모듈로 불러올 수 있게 한다.
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
