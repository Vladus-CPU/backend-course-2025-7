CREATE TABLE IF NOT EXISTS inventory (
    id SERIAL PRIMARY KEY,
    inventory_name VARCHAR(255) NOT NULL,
    description TEXT,
    photourl VARCHAR(255),
    photofilename VARCHAR(255)
);