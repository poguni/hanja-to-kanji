# 한자음으로 읽는 일본어 (Hanja to Kanji)

한국 사람이 이미 알고 있는 한자음으로 일본어 한자 읽기를 쉽게 익히는 학습 앱입니다. 일본 상용한자 2,136자 전부와 자주 쓰는 단어 8,000개를 다루고, '학(學)→가쿠'처럼 두 나라 한자음 사이의 규칙으로 읽기를 짐작하는 법을 알려 줍니다. 매일 조금씩 퀴즈를 풀면 잊을 때쯤 다시 복습시켜 주고, 한국어와 뜻이 달라 헷갈리는 단어 71개도 따로 모아 짚어 줍니다.

A study app that helps Korean speakers read Japanese kanji by building on the Hanja sounds they already know. It covers all 2,136 everyday kanji taught in Japan and 8,000 common words, and shows the patterns that link the two languages' readings (學 is "hak" in Korean and "gaku" in Japanese) so you can guess new words. Short daily quizzes bring words back just before you'd forget them, and 71 tricky words that mean something different in Korean get their own practice.

서버와 로그인 없이 GitHub Pages에서 동작하고, 학습 기록은 브라우저에만 저장됩니다.

- 기획: [docs/prd-hanja-to-kanji.md](docs/prd-hanja-to-kanji.md)
- 디자인: [design/DESIGN.md](design/DESIGN.md)
- 구현 계획: [docs/Implementation Plan.md](docs/Implementation%20Plan.md)
- 데이터 출처·라이선스: [ATTRIBUTION.md](ATTRIBUTION.md)

## 준비

앱 데이터(`data/*.json`)와 vis-network(`vendor/`)는 저장소에 들어 있습니다. **앱만 실행할 때는 Python만 있으면 됩니다**(로컬 서버는 표준 라이브러리만 씀). 아래 설치는 테스트하거나 데이터를 다시 만들 때 필요합니다.

| 도구 | 버전 | 쓰는 곳 |
|---|---|---|
| Python | 3.11 이상 (개발 환경 3.14) | 로컬 서버, 데이터 빌드, pytest |
| Node.js | 22 이상 (개발 환경 24) | JS 단위 테스트, E2E(Playwright), 문구·색 검사 |

```bash
# Python 가상 환경 (데이터 빌드·pytest)
python -m venv .venv
.venv\Scripts\activate          # macOS·Linux: source .venv/bin/activate
pip install -r requirements.txt

# Node 개발 도구 (Playwright, axe 접근성 검사)
npm install
npx playwright install chromium
```

## 실행

ES 모듈과 서비스 워커를 쓰므로 파일을 직접 열지 말고 로컬 서버로 엽니다.

```bash
npm run serve                   # http://localhost:8000 (python tools/serve.py 8000과 같음)
```

- 서비스 워커는 네트워크를 먼저 쓰고, 3초 안에 응답이 없거나 오프라인이면 캐시로 엽니다. 그래서 개발 중 고친 파일은 새로 고침하면 바로 반영됩니다.
- 학습 기록은 브라우저의 localStorage(`h2k.*`)에 저장됩니다. 처음부터 다시 해 보려면 설정 화면의 초기화를 쓰세요.

## 데이터 다시 만들기

`tools/`의 표(`ko_meanings.tsv`, `falsefriends.tsv`, `falsefriends_quiz.tsv`, `rule_defs.yaml` 등)를 고쳤을 때만 필요합니다.

```bash
python tools/fetch_sources.py   # 원본 사전을 tools/raw/에 받음(약 74MB), 이미 받은 파일은 건너뜀 (--force로 다시 받기)
python tools/build_data.py      # data/*.json 6개와 tools/out/의 규칙·음부 리포트를 다시 만듦
```

- 받은 원본의 해시는 `tools/out/sources.lock.json`에 기록됩니다. 출처와 라이선스는 [ATTRIBUTION.md](ATTRIBUTION.md)를 보세요.
- 같은 입력이면 같은 결과 파일이 나옵니다. 고친 표의 내용이 잘못되면(예: 퀴즈 문장에 그 단어가 없음) 빌드가 오류로 멈춥니다.
- Windows 콘솔에서 출력 글자 때문에 오류가 나면 `$env:PYTHONIOENCODING='utf-8'`(PowerShell)을 먼저 설정하세요.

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

| 폴더·파일 | 내용 |
|---|---|
| `index.html`, `sw.js` | 앱 첫 페이지, 오프라인용 서비스 워커 |
| `js/core/` | 화면과 상관없는 학습 로직 (복습 일정, 오답 보기, 규칙 판정, 연속 학습일 등) |
| `js/ui/` | 화면(`screens/`), 공통 부품(`components/`), 라우터·문구·테마 불러오기 |
| `css/` | 두 테마가 함께 쓰는 기본·부품·화면 스타일 |
| `themes/transit/`, `themes/constellation/` | 노선도·별자리 테마 (색 토큰, 문구, 글꼴, 테마 전용 부품) |
| `data/` | 앱이 읽는 데이터 JSON (`tools/build_data.py`로 생성) |
| `vendor/` | 별자리 그림에 쓰는 vis-network |
| `tools/` | 데이터 빌드 스크립트(`pipeline/`), 손으로 고친 표(`*.tsv`, `rule_defs.yaml`), 문구·색 검사, 로컬 서버 (`raw/`는 git 제외, `out/`은 리포트) |
| `tests/py`, `tests/unit`, `tests/e2e`, `tests/deploy` | 데이터·로직·화면·배포 주소 테스트 (`tests/fixtures/`는 Python·JS가 함께 쓰는 케이스) |
| `design/` | 디자인 가이드와 시안 |
| `docs/` | 기획서, 구현 계획, M1 사용 피드백 |
