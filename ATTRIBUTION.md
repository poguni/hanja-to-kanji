# 데이터 출처와 라이선스

이 앱은 아래 공개 데이터를 가공해 `data/*.json`으로 배포합니다.
CC BY-SA 데이터를 가공한 결과물이므로 **`data/` 폴더의 가공 데이터는 CC BY-SA 4.0으로 공개**합니다.

- 원본은 `python tools/fetch_sources.py`로 `tools/raw/`에 내려받습니다(저장소에는 넣지 않음).
- 실제로 받은 파일의 주소·크기·SHA-256·받은 시각은 [`tools/out/sources.lock.json`](tools/out/sources.lock.json)에 기록됩니다.

## 출처

| 데이터 | 출처 | 버전 | 용도 | 라이선스 |
|---|---|---|---|---|
| 한자 정보 | [KANJIDIC2](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project), Electronic Dictionary Research and Development Group (EDRDG) | 받은 날짜 기준(lock 파일) | 음독·훈독, 영어 뜻, 획수, 빈도, 한국 한자음, 상용한자 범위(grade) | [CC BY-SA 4.0](https://www.edrdg.org/edrdg/licence.html) |
| 어휘 | [JMdict](https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project), EDRDG | 받은 날짜 기준(lock 파일) | 단어, 읽기, 영어 뜻, 빈도 표시 | [CC BY-SA 4.0](https://www.edrdg.org/edrdg/licence.html) |
| 단어 읽기 분할 | [JmdictFurigana](https://github.com/Doublevil/JmdictFurigana), Doublevil | 2.3.1+2026-11-25 | 단어별 한자 읽기 분할 | CC BY-SA 4.0 |
| 음부·구성 요소 | [KanjiVG](https://kanjivg.tagaini.net/), Ulrich Apel 외 | r20260714 | 음부 가족(`kvg:phon`) | CC BY-SA 3.0 |
| 자형 이체자 | [Unicode Unihan Database](https://www.unicode.org/charts/unihan.html) | 18.0.0 | 신자체·정자체 대응(kTraditionalVariant) | [Unicode License v3](https://www.unicode.org/license.txt) |
| JLPT 급수 | Jonathan Waller의 JLPT 자료(tanos.co.uk)를 담은 [kanji-data](https://github.com/davidluzgouveia/kanji-data) | 커밋 `00fd707` | N5~N1 급수(`jlpt_new` 필드만 사용, **비공식 추정**) | 급수 자료: CC BY (Jonathan Waller) · 저장소: MIT |
| 한국어 훈 | [libhangul](https://github.com/libhangul/libhangul) `data/hanja/hanja.txt`, 최환진(Choe Hwanjin) | 커밋 `717409c` | 한자 훈(學 → 배울) | BSD-3-Clause |
| 예문 | [Tatoeba](https://tatoeba.org/) 일본어·한국어 문장, 연결, 일본어 색인 | 받은 날짜 기준(lock 파일) | 예문, 착각 문장 퀴즈 재료 | CC BY 2.0 FR |
| 한국어 단어 뜻 | 자체 작성(영어 뜻을 바탕으로 초안 작성 후 검수) | — | 단어 카드 | CC BY-SA 4.0 (가공 데이터와 같음) |
| 뜻이 다른 한자어 | 자체 큐레이션 | — | 주의 어휘, 착각 문장 퀴즈 | CC BY-SA 4.0 (가공 데이터와 같음) |

## 함께 배포하는 프로그램

| 프로그램 | 출처 | 버전 | 용도 | 라이선스 |
|---|---|---|---|---|
| vis-network | [visjs/vis-network](https://github.com/visjs/vis-network), Almende B.V. · visjs contributors | 10.1.5 (`vendor/vis-network/vis-network.min.js`, npm 패키지의 `standalone/umd`를 그대로 복사) | 별자리 테마의 '단어로 보기' 그림(그 보기를 처음 열 때만 받음) | Apache-2.0 또는 MIT 중 선택 — 라이선스 원문은 `vendor/vis-network/` |

## 참고 사항

- **JLPT 급수**: JLPT 공식 한자·단어 목록은 2010년 개정 이후 공개되지 않았습니다. 앱의 급수 표시는 비공식 추정입니다.
- **kanji-data**: 저장소에는 WaniKani 유래 항목도 들어 있지만, 이 앱은 `jlpt_new` 필드만 읽고 다른 필드는 쓰지 않습니다.
- **libhangul 라이선스 고지** (BSD-3-Clause 조건에 따라 그대로 옮김):

  > Copyright (c) 2005,2006 Choe Hwanjin. All rights reserved.
  >
  > Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:
  > 1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
  > 2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.
  > 3. Neither the name of the author nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.
  >
  > THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
