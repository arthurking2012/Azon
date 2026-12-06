import express from 'express';
import multer from 'multer';
import crypto from 'crypto';
import { queryOne, run } from '../db.js';
import { requireAuth } from '../auth.js';

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only image files (PNG, JPG, WEBP, GIF) are allowed.'));
    }
  },
});

router.post('/', requireAuth, upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided.' });
    }
    const id = crypto.randomUUID();
    const base64 = req.file.buffer.toString('base64');
    await run(
      'INSERT INTO uploaded_files (id, mime, data_base64, created_at) VALUES (?, ?, ?, ?)',
      [id, req.file.mimetype, base64, new Date().toISOString()]
    );
    res.json({ url: `/uploads/${id}` });
  } catch (err) {
    console.error('Upload error:', err);
    res.status(500).json({ error: 'Failed to store uploaded image.' });
  }
});

export async function serveUploadedFile(req, res, next) {
  try {
    const file = await queryOne('SELECT mime, data_base64 FROM uploaded_files WHERE id = ?', [req.params.id]);
    if (!file) return next();
    const buf = Buffer.from(file.data_base64, 'base64');
    res.setHeader('Content-Type', file.mime);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(buf);
  } catch (err) {
    next(err);
  }
}

export default router;
