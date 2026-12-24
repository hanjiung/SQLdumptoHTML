-- Fictional inventory for the built-in sample. UTF-8.
CREATE TABLE shelves (
  id INT NOT NULL COMMENT '서가 ID',
  label VARCHAR(30) NOT NULL COMMENT '서가 이름',
  floor_no INT NOT NULL COMMENT '층',
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='서가';

INSERT INTO shelves VALUES
(1, '자연과학', 1),
(2, '문학', 2),
(3, '디자인', 2);

CREATE TABLE books (
  book_code CHAR(6) NOT NULL COMMENT '도서 코드',
  title VARCHAR(100) NOT NULL COMMENT '책 제목',
  shelf_id INT NOT NULL COMMENT '서가 ID',
  copies INT NOT NULL COMMENT '보유 권수',
  price INT NOT NULL COMMENT '가격(원)',
  added_at DATETIME NOT NULL COMMENT '등록 시각',
  note TEXT COMMENT '비고',
  PRIMARY KEY (book_code),
  CONSTRAINT fk_books_shelves FOREIGN KEY (shelf_id) REFERENCES shelves (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='도서 목록';

INSERT INTO books VALUES
('000014', '바람이 남긴 지도', 2, 3, 14500, '2025-04-12 10:10:00', '추천 도서'),
('000028', '씨앗에서 숲까지', 1, 5, 18200, '2025-04-14 14:30:00', NULL),
('000043', '파란색의 열두 이름', 3, 2, 21000, '2025-05-02 09:10:00', '도판 포함'),
('000061', '해가 진 뒤의 정원', 2, 1, 13500, '2025-05-07 17:00:00', ''),
('000079', '관찰 노트, 새와 구름', 1, 4, 19600, '2025-06-19 11:25:00', 'Field notes'),
('000082', '사물의 옆모습', 3, 2, 24000, '2025-06-27 12:00:00', NULL);

CREATE TABLE reservations (
  id INT NOT NULL COMMENT '예약 ID',
  book_code CHAR(6) NOT NULL COMMENT '도서 코드',
  requested_at DATETIME NOT NULL COMMENT '신청 시각',
  PRIMARY KEY (id),
  FOREIGN KEY (book_code) REFERENCES books (book_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='예약 내역';
