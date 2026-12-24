# SQL Dump to HTML

MySQL·MariaDB 덤프를 브라우저에서 표로 열고, 검색 가능한 HTML이나 엑셀 파일로 저장합니다. 데이터베이스 설치나 서버 연결이 필요 없습니다.

**[ZIP 다운로드](https://github.com/hanjiung/SQLdumptoHTML/archive/refs/heads/public.zip)** · [뷰어 파일](./index.html) · [예제 SQL](./sample.sql)

## 시작하기

1. ZIP을 내려받아 압축을 푼 뒤 `index.html`을 최신 Chrome 또는 Edge로 엽니다. **이 파일 하나만 따로 보관해도 됩니다.**
2. **예제 데이터로 둘러보기**를 눌러 가상의 도서관 데이터를 열어 보세요. 내 파일을 보려면 UTF-8 형식의 `.sql` 파일을 화면에 끌어다 놓습니다.
3. 왼쪽에서 표를 고르고 검색할 열을 선택합니다. 열 제목을 누르면 정렬되고 행을 누르면 긴 내용도 펼쳐 볼 수 있습니다.
4. **다른 SQL 열기**로 파일을 바꾸거나 **HTML 저장** 또는 **엑셀 저장**으로 결과를 내려받습니다.

![예제 도서 목록에서 도서 코드, 책 제목, 보유 권수, 가격을 확인하는 화면](docs/preview.png)

## 저장 형식

| 버튼 | 저장되는 내용 |
| --- | --- |
| HTML 저장 | 데이터를 포함한 별도 보기 파일입니다. 원본 SQL 없이도 표와 열 정보를 검색하고 정렬할 수 있습니다. |
| 엑셀 저장 | 목록 시트와 테이블별 시트를 담은 `.xlsx` 파일입니다. 큰 표는 엑셀 행 수 한도에 맞춰 여러 시트로 나눕니다. |

**저장 전에 확인하세요.** 선택한 파일은 브라우저 안에서 처리합니다. SQL 명령을 실행하거나 서버로 전송하지 않습니다. 두 저장 방식 모두 검색 필터와 관계없이 모든 표와 행을 담습니다. 개인정보나 인증 정보도 자동으로 가려지지 않으므로 결과 파일을 공유할 때 주의하세요.

## 지원 범위

- UTF-8 MySQL·MariaDB 덤프의 일반적인 `CREATE TABLE` 및 `INSERT INTO … VALUES` 구문을 읽습니다. 테이블명과 열 이름은 영문, 숫자, 밑줄 및 달러 기호를 지원합니다.
- `COMMENT`가 있으면 표와 열에 설명을 표시합니다. **열 정보**에서 원래 이름, 자료형, 기본 키, 단일 열 외래 키 및 NULL 개수를 확인할 수 있습니다.
- 열 정의가 없는 INSERT는 텍스트로 읽습니다. 열 이름도 없으면 `column_1`, `column_2` 순서로 표시합니다.
- 표준 형식으로 판독 가능한 PNG·JPEG·WebP는 행 상세 보기에서 미리 볼 수 있습니다. 다른 바이너리는 크기만 표시하며 엑셀에는 이미지 정보만 기록합니다.
- Oracle과 MSSQL 전용 구문이나 백업 파일을 감지하면 **지원하지 않는 형식입니다**라는 안내를 표시합니다. 공통 SQL 구문만 있는 파일에서는 원래 DB 종류를 판별하기 어려울 수 있습니다.
- 압축 파일은 풀어서 열어 주세요. 저장 프로시저, SQL 함수 실행, 쿼리 결과 생성, 원본 데이터베이스 복원은 지원하지 않습니다. 대용량 파일은 사용 가능한 브라우저 메모리의 영향을 받습니다.

## 개발

배포 파일인 `index.html`은 `src/`의 소스와 `sample.sql`을 묶어 생성합니다. 개발용 빌드에는 Python 3.9 이상, 테스트에는 Node.js 22 이상을 권장합니다. 외부 패키지는 필요 없습니다.

```sh
python build.py
node --test tests/viewer.mjs
```

`sample.sql`은 배포 파일에 포함됩니다. 예제에는 공개해도 되는 가상 데이터만 사용하세요.

## Quick start

[Download the ZIP](https://github.com/hanjiung/SQLdumptoHTML/archive/refs/heads/public.zip), extract it, and open `index.html` in Chrome or Edge. Drop a UTF-8 MySQL or MariaDB dump into the window. The UI is in Korean. Processing stays in your browser. Both HTML and Excel exports include all rows, even when a filter is active.
