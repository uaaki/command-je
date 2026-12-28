# command-je — 마인크래프트 JE 명령어 검색기

Minecraft Java Edition **26.4 ~ 1.21.5** (11개 버전)의 명령어 문법, 커맨드 블록·서버 콘솔 실행 환경, 공식 Brigadier 문법 트리(`misode/mcmeta`), 게임룰(`snake_case` ↔ `camelCase`) 비교, 버전별 변경점을 한곳에서 검색할 수 있는 정적 웹 앱입니다.

## 🔗 관련 링크

- **Live Demo**: [https://uaaki.github.io/command-je](https://uaaki.github.io/command-je)
- **Data Source (Mirroring)**: [misode/mcmeta](https://github.com/misode/mcmeta)  
  *본 프로젝트는 `misode/mcmeta`의 데이터를 미러링하여 사용하며, **매주 월요일 또는 원본 레포지토리에 변경사항이 발생할 시** 자동으로 데이터를 동기화합니다.*

## 주요 기능

- **명령어 검색**: 한글/영문 키워드 검색, 환경별(`인게임 채팅` / `커맨드 블록` / `서버 콘솔`) 필터, 문법 하이라이팅, 인게임(`/`) · 콘솔 모드 원클릭 복사
- **버전 간 문법 비교**: 선택한 두 버전의 문법 및 공식 Brigadier 트리 차이 비교
- **빠른 치환**: 예제의 대상(`@s`, `@p`, `@a`, `@r`), 좌표, 수량을 즉시 바꿔서 복사
- **게임룰 비교**: `1.21.11+` `snake_case`와 구버전 `camelCase` 대조 및 반전(`inverted`) 규칙 안내
- **버전별 변경점**: 26.4 ~ 1.21.5 타임라인 및 명령어 바로가기
- **로컬 저장 & 백업**: 북마크, 개인 메모가 브라우저 `localStorage`에 자동 저장되며 JSON 내보내기/가져오기 지원

## 로컬 실행

```bash
npm install
npm run dev
```

## 정적 빌드

```bash
npm run lint
npm run build
```
