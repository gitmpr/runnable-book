# SQL: NULL and joins

`NULL` does not mean zero or empty. It means *unknown*, and a comparison with something
unknown is itself unknown. `WHERE` keeps only rows for which the condition is true.

```sql,run
SELECT 1 = 1       AS equal,
       NULL = NULL AS null_equals_null,
       NULL IS NULL AS null_is_null;
```

Every block starts with an empty SQLite database, so each one creates its own tables.

```sql,run
CREATE TABLE author (id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE book (title TEXT, author_id INTEGER REFERENCES author(id));

INSERT INTO author VALUES (1, 'Ada'), (2, 'Grace'), (3, 'Linus');
INSERT INTO book VALUES
    ('Engines', 1), ('Notes', 1), ('Compilers', 2), ('Anonymous', NULL);

-- Only authors that have a book
SELECT name, title FROM author JOIN book ON author_id = author.id;

-- All authors, with NULL where there is no book
SELECT name, title FROM author LEFT JOIN book ON author_id = author.id;
```

## Break it: the empty NOT IN

Which author has no book? This query looks right and finds nobody.

```sql,run
CREATE TABLE author (id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE book (title TEXT, author_id INTEGER);
INSERT INTO author VALUES (1, 'Ada'), (2, 'Grace'), (3, 'Linus');
INSERT INTO book VALUES ('Engines', 1), ('Compilers', 2), ('Anonymous', NULL);

SELECT name FROM author
WHERE id NOT IN (SELECT author_id FROM book);

SELECT name FROM author
WHERE NOT EXISTS (SELECT 1 FROM book WHERE author_id = author.id);
```

One book has an unknown author. That could be Linus, so SQL will not say he is *not* in
the list. `NOT EXISTS` asks a question that does have an answer.

## Break it: a book by nobody

```sql,run,fails
CREATE TABLE author (id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE book (title TEXT, author_id INTEGER REFERENCES author(id));

INSERT INTO book VALUES ('Ghost story', 99);
```

SQLite only checks foreign keys if you ask it to. This book switches the check on for you;
in your own programs, run `PRAGMA foreign_keys = ON` on every connection.
