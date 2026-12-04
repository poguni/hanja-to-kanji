# 한자음으로 읽는 일본어 (Hanja to Kanji)

한국 사람이 이미 알고 있는 한자음으로 일본어 한자 읽기를 쉽게 익히는 학습 앱입니다. 일본 상용한자 2,136자 전부와 자주 쓰는 단어 8,000개를 다루고, '학(學)→가쿠'처럼 두 나라 한자음 사이의 규칙으로 읽기를 짐작하는 법을 알려 줍니다. 매일 조금씩 퀴즈를 풀면 잊을 때쯤 다시 복습시켜 주고, 한국어와 뜻이 달라 헷갈리는 단어 71개도 따로 모아 짚어 줍니다.

A study app that helps Korean speakers read Japanese kanji by building on the Hanja sounds they already know. It covers all 2,136 everyday kanji taught in Japan and 8,000 common words, and shows the patterns that link the two languages' readings (學 is "hak" in Korean and "gaku" in Japanese) so you can guess new words. Short daily quizzes bring words back just before you'd forget them, and 71 tricky words that mean something different in Korean get their own practice.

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

## 배포 (GitHub Pages)

빌드 과정 없이 저장소 그대로 배포합니다. `.nojekyll` 파일이 있어 GitHub가 파일을 가공하지 않습니다.

1. GitHub 저장소 → **Settings** → **Pages**
2. **Build and deployment**의 Source를 **Deploy from a branch**로 고릅니다.
3. Branch를 **main**, 폴더를 **/ (root)**로 고르고 **Save**를 누릅니다.
4. 1~2분 뒤 `https://<계정>.github.io/<저장소>/`에서 열립니다. 이후에는 main에 push할 때마다 다시 배포됩니다.

배포 주소 점검(빠진 파일, 압축, 4G에서 첫 화면 3초, 학습 한 문제):

```powershell
$env:BASE_URL='https://poguni.github.io/hanja-to-kanji/'; npm run test:deploy
```

## 테스트

| 명령 | 대상 |
|---|---|
| `python -m pytest tests/py` | 데이터 파이프라인 (가상 환경 활성화 후) |
| `npm run test:unit` | `js/core/` 순수 로직 (node --test) |
| `npm run test:e2e` | 화면 E2E (Playwright, 너비 1440·390·360px) |
| `npm run test:deploy` | 배포 주소 점검 (`BASE_URL` 필요, 위 '배포' 참고) |

## 폴더

| 폴더 | 내용 |
|---|---|
| `design/` | 디자인 가이드와 시안 |
| `docs/` | 기획서, 구현 계획 |
| `tools/` | 데이터 빌드 스크립트 (`raw/`는 git 제외, `out/`은 리포트) |
| `tests/py`, `tests/unit`, `tests/e2e` | 테스트 |

앱 코드(`js/`, `css/`, `themes/`)와 데이터(`data/`)는 구현 계획의 단계마다 추가됩니다.
