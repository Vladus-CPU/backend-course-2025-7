CREATE TABLE IF NOT EXISTS inventory (
    id SERIAL PRIMARY KEY,
    inventory_name VARCHAR(255) NOT NULL,
    description TEXT,
    photourl VARCHAR(255),
    photofilename VARCHAR(255)
);

INSERT INTO inventory(inventory_name, description) VALUES ('Test Item 1', 'Test 1');