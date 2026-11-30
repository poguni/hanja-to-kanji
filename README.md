# 한자음으로 읽는 일본어 (Hanja to Kanji)

한국 한자음을 실마리로 일본어 한자어의 음독을 추측하며 배우는 개인용 학습 웹 앱입니다.
서버와 로그인 없이 GitHub Pages에서 동작하고, 학습 기록은 브라우저에만 저장됩니다.

- 기획: [docs/prd-hanja-to-kanji.md](docs/prd-hanja-to-kanji.md)
- 디자인: [design/DESIGN.md](design/DESIGN.md)
- 구현 계획: [docs/Implementation Plan.md](docs/Implementation%20Plan.md)
- 데이터 출처·라이선스: [ATTRIBUTION.md](ATTRIBUTION.md)

## 준비

| 도구 | 버전 |
|---|---|
| Python | 3.11 이상 (개발 환경 3.14) |
| Node.js | 22 이상 (개발 환경 24) |

```bash
# Python 가상 환경 (데이터 파이프라인·pytest)
python -m venv .venv
.venv\Scripts\activate          # macOS·Linux: source .venv/bin/activate
pip install -r requirements.txt

# Node 개발 도구 (Playwright)
npm install
npx playwright install chromium
```

## 원본 데이터 내려받기

```bash
python tools/fetch_sources.py   # tools/raw/에 약 77MB, 이미 받은 파일은 건너뜀 (--force로 다시 받기)
```

받은 파일의 해시는 `tools/out/sources.lock.json`에 기록됩니다. 출처와 라이선스는 [ATTRIBUTION.md](ATTRIBUTION.md)를 보세요.

## 실행

ES 모듈을 쓰므로 파일을 직접 열지 말고 로컬 서버로 엽니다.

```bash
npm run serve                   # http://localhost:8000
```

## 테스트

| 명령 | 대상 |
|---|---|
| `python -m pytest tests/py` | 데이터 파이프라인 (가상 환경 활성화 후) |
| `npm run test:unit` | `js/core/` 순수 로직 (node --test) |
| `npm run test:e2e` | 화면 E2E (Playwright, 너비 1440·390·360px) |

## 폴더

| 폴더 | 내용 |
|---|---|
| `design/` | 디자인 가이드와 시안 |
| `docs/` | 기획서, 구현 계획 |
| `tools/` | 데이터 빌드 스크립트 (`raw/`는 git 제외, `out/`은 리포트) |
| `tests/py`, `tests/unit`, `tests/e2e` | 테스트 |

앱 코드(`js/`, `css/`, `themes/`)와 데이터(`data/`)는 구현 계획의 단계마다 추가됩니다.
