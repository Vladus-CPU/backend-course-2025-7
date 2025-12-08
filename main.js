const fs = require('fs');
const http = require('http');
const commander = require('commander');
const path = require('path');
const express = require('express');
const multer = require('multer');
const swaggerJsdoc = require('swagger-jsdoc');
const swaggerUi = require('swagger-ui-express');
const program = commander.program;
require('dotenv').config();
console.log("ПЕРЕВІРКА ПЕРЕЗАПУСКУ!!! 2 ");
const pgp = require('pg-promise')();
const db = pgp({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD });

db.connect()
    .then(obj => {
        obj.done();
        console.log('Connected to database');
    })
    .catch(e => {
        console.log('ERROR connecting to database: ' + e.message);
    });

program
    .option('-h, --host <host>', 'server address', process.env.HOST || '0.0.0.0')
    .option('-p, --port <port>', 'server port', process.env.PORT || 1337)
    .option('-c, --cache <cache>', 'path to cache directory', process.env.CACHE || './cache');

program.parse();
const options = program.opts();
if (!fs.existsSync(options.cache)) {
    fs.mkdirSync(options.cache, { 
        recursive: true 
    });
}

const app = express();
const server = http.createServer(app);
// let inventory = {};

let nextid = 1;
function genid() {
    return (nextid++).toString();
}

app.use(express.json());
app.use(express.urlencoded({ 
    extended: true 
}));
const cachepath = '/' + path.basename(options.cache);
app.use(cachepath, express.static(options.cache));
app.use(express.static('Forms'));
const storage = multer.diskStorage({
    destination: function (request, file, callback) {
        callback(null, options.cache);
    },
    filename: function (request, file, callback) {
        const newFile = Date.now() + '-' + file.originalname;
        request.generatedfile = newFile; 
        callback(null, newFile);
    }
});

const upload = multer({ storage: storage });

const swaggerOptions = {
    definition: {
        swagger: '2.0',
        info: {
            title: 'Inventory API',
            version: '1.0.0',
            description: 'API для управління інвентарем',
        },
    },
    apis: ['./main.js'],
};
const swaggerSpec = swaggerJsdoc(swaggerOptions);
app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

/**
 * @swagger
 * /register:
 *   post:
 *     summary: Реєстрація нового елемента інвентаря
 *     consumes:
 *       - multipart/form-data
 *     parameters:
 *       - in: formData
 *         name: inventory_name
 *         required: true
 *         type: string
 *         description: Назва елемента
 *       - in: formData
 *         name: description
 *         type: string
 *         description: Опис елемента
 *       - in: formData
 *         name: photo
 *         required: true
 *         type: file
 *         description: Фото елемента
 *     responses:
 *       201:
 *         description: Елемент створено
 *       400:
 *         description: Помилка вхідних даних
 */
app.post('/register', upload.single('photo'), async function (request, response) {
    const inventory_name = request.body.inventory_name;
    const description = request.body.description || '';
    if (!inventory_name) {
        return response.status(400).send('Missing inventory_name');
    }
    if (!request.file) {
        return response.status(400).send('Missing photo file');
    }
    const photofilename = request.file.filename;
    const photourl = cachepath + '/' + photofilename;
    try {
        const newitem = await db.one(
            'INSERT INTO inventory(inventory_name, description, photourl, photofilename) VALUES($1, $2, $3, $4) RETURNING *',
            [inventory_name, description, photourl, photofilename]
        );
        response.status(201).json(newitem);
    } catch (err) {
        console.error(err);
        response.status(500).send(err.message);
    }
});

/**
 * @swagger
 * /inventory:
 *   get:
 *     summary: Отримання всіх елементів інвентаря
 *     responses:
 *       200:
 *         description: Список елементів
 */
app.get('/inventory', async function (request, response) {
    try {
        const items = await db.any('SELECT * FROM inventory');
        response.status(200).json(items);
    } catch (err) {
        response.status(500).send(err.message);
    }
});

/**
 * @swagger
 * /inventory/{id}:
 *   get:
 *     summary: Отримання елемента інвентаря за ID
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         type: string
 *         description: ID елемента
 *     responses:
 *       200:
 *         description: Елемент знайдено
 *       404:
 *         description: Елемент не знайдено
 */
app.get('/inventory/:id', async function (request, response) {
    const id = request.params.id;
    try {
        const item = await db.oneOrNone('SELECT * FROM inventory WHERE id = $1', [id]);
        if (!item) {
            return response.status(404).send('Not found');
        }
        response.status(200).json(item);
    } catch (err) {
        response.status(500).send(err.message);
    }
});

/**
 * @swagger
 * /inventory/{id}:
 *   put:
 *     summary: Оновлення елемента інвентаря за ID
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         type: string
 *         description: ID елемента
 *       - in: body
 *         name: body
 *         schema:
 *           type: object
 *           properties:
 *             inventory_name:
 *               type: string
 *             description:
 *               type: string
 *     responses:
 *       200:
 *         description: Елемент оновлено
 *       404:
 *         description: Елемент не знайдено
 *       400:
 *         description: Помилка вхідних даних
 */
app.put('/inventory/:id', async function (request, response) {
    const id = request.params.id;
    const inventory_name = request.body.inventory_name;
    const description = request.body.description;
    if (!inventory_name && description === undefined) {
        return response.status(400).send('Missing inventory_name or description');
    }
    try {
        const item = await db.oneOrNone('SELECT * FROM inventory WHERE id = $1', [id]);
        if (!item) {
            return response.status(404).send('Not found');
        }
        const newName = inventory_name !== undefined ? inventory_name : item.inventory_name;
        const newDesc = description !== undefined ? description : item.description;
        const updatedItem = await db.one(
            'UPDATE inventory SET inventory_name=$1, description=$2 WHERE id=$3 RETURNING *',
            [newName, newDesc, id]
        );
        response.status(200).json(updatedItem);
    } catch (err) {
        response.status(500).send(err.message);
    }
});

/**
 * @swagger
 * /inventory/{id}/photo:
 *   get:
 *     summary: Отримання фото елемента інвентаря за ID
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         type: string
 *         description: ID елемента
 *     responses:
 *       200:
 *         description: Фото знайдено
 *       404:
 *         description: Елемент або фото не знайдено
 */
app.get('/inventory/:id/photo', async function (request, response) {
    const id = request.params.id;
    try {
        const item = await db.oneOrNone('SELECT * FROM inventory WHERE id = $1', [id]);
        if (!item) {
            return response.status(404).send('Not found');
        }
        const photoPath = path.resolve(options.cache, item.photofilename);
        try {
            await fs.promises.access(photoPath);
            response.status(200).header('Content-Type', 'image/jpeg');
            response.sendFile(photoPath);
        } catch {
            return response.status(404).send('Photo not found on disk');
        }
    } catch (err) {
        response.status(500).send(err.message);
    }
});

/**
 * @swagger
 * /inventory/{id}/photo:
 *   put:
 *     summary: Оновлення фото елемента інвентаря за ID
 *     consumes:
 *       - multipart/form-data
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         type: string
 *         description: ID елемента
 *       - in: formData
 *         name: photo
 *         required: true
 *         type: file
 *         description: Нове фото
 *     responses:
 *       200:
 *         description: Фото оновлено
 *       404:
 *         description: Елемент не знайдено
 *       400:
 *         description: Помилка вхідних даних
 */
app.put('/inventory/:id/photo', upload.single('photo'), async function (request, response) {
    const id = request.params.id;
    if (!request.file) {
        return response.status(400).send('Missing photo file');
    }
    try {
        const item = await db.oneOrNone('SELECT * FROM inventory WHERE id = $1', [id]);
        if (!item) {
            return response.status(404).send('Not found');
        }
        const photofilename = request.file.filename;
        const photourl = cachepath + '/' + request.file.filename;
        const updatedItem = await db.one(
            'UPDATE inventory SET photourl=$1, photofilename=$2 WHERE id=$3 RETURNING *',
            [photourl, photofilename, id]
        );
        response.status(200).json(updatedItem);
    } catch (err) {
        response.status(500).send(err.message);
    }
});

/**
 * @swagger
 * /inventory/{id}:
 *   delete:
 *     summary: Видалення елемента інвентаря за ID
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         type: string
 *         description: ID елемента
 *     responses:
 *       200:
 *         description: Елемент видалено
 *       404:
 *         description: Елемент не знайдено
 */
app.delete('/inventory/:id', async function (request, response) {
    const id = request.params.id;
    try {
        const item = await db.oneOrNone('SELECT photofilename FROM inventory WHERE id = $1', [id]);
        if (!item) {
            return response.status(404).send('Not found');
        }
        await db.none('DELETE FROM inventory WHERE id = $1', [id]);
        if (item.photofilename) {
            const photoPath = path.join(options.cache, item.photofilename);
            try {
                await fs.promises.unlink(photoPath);
            } catch (err) {
                console.error(`Error deleting photo file: ${err.message}`);
            }
        }
        response.status(200).send('Deleted');
    } catch (err) {
        response.status(500).send(err.message);
    }
});

/**
 * @swagger
 * /search:
 *   post:
 *     summary: Пошук елемента інвентаря за ID
 *     parameters:
 *       - in: body
 *         name: body
 *         schema:
 *           type: object
 *           properties:
 *             id:
 *               type: string
 *               required: true
 *             includePhoto:
 *               type: string
 *               enum: [on]
 *     responses:
 *       200:
 *         description: Результат пошуку
 *       404:
 *         description: Елемент не знайдено
 */
app.post('/search', async function (request, response) {
    const id = request.body.id;
    const includePhoto = request.body.includePhoto === 'on';
    try {
        const item = await db.oneOrNone('SELECT * FROM inventory WHERE id = $1', [id]);
                if (!item) {
            return response.status(404).send('Not found');
        }
        if (!item.photofilename) {
            return response.status(404).send('Not found');
        }
        let description = item.description;
        if (includePhoto && item.photourl) {
            if (description) {
                description += ' ';
            }
            description += 'Photo: ' + item.photourl;
        }
        const result = {
            id: item.id,
            inventory_name: item.inventory_name,
            description: description
        };
        response.json(result);
    } catch (err) {
        response.status(500).send(err.message);
    }
});

app.use(function (request, response) {
    response.status(405).send('Method Not Allowed');
});

server.listen(options.port, options.host, function () {
    console.log(`Server running at http://${options.host}:${options.port}/`);
});