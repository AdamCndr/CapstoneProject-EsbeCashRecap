import Joi from 'joi';

export const LoginPayloadSchema = Joi.object({
  username: Joi.string().trim().min(1).required().messages({
    'string.base': 'Username harus berupa teks',
    'string.empty': 'Username tidak boleh kosong',
    'string.min': 'Username tidak boleh kosong',
    'any.required': 'Username wajib diisi',
  }),
  password: Joi.string().min(1).required().messages({
    'string.base': 'Password harus berupa teks',
    'string.empty': 'Password tidak boleh kosong',
    'string.min': 'Password tidak boleh kosong',
    'any.required': 'Password wajib diisi',
  }),
}).options({ abortEarly: false });

export const UpdateMePayloadSchema = Joi.object({
  name: Joi.string().trim().min(1).max(100).optional().messages({
    'string.empty': 'Nama lengkap tidak boleh kosong',
    'string.max': 'Nama lengkap maksimal 100 karakter',
  }),
  fullname: Joi.string().trim().min(1).max(100).optional().messages({
    'string.empty': 'Nama lengkap tidak boleh kosong',
    'string.max': 'Nama lengkap maksimal 100 karakter',
  }),
  username: Joi.string()
    .trim()
    .lowercase()
    .min(3)
    .max(50)
    .pattern(/^[a-z0-9._-]+$/)
    .optional()
    .messages({
      'string.base': 'Username harus berupa teks',
      'string.empty': 'Username tidak boleh kosong',
      'string.min': 'Username minimal 3 karakter',
      'string.max': 'Username maksimal 50 karakter',
      'string.pattern.base': 'Username hanya boleh berisi huruf kecil, angka, titik, garis bawah (_), atau strip (-)',
    }),
  password: Joi.string().min(6).max(100).optional().messages({
    'string.base': 'Password harus berupa teks',
    'string.empty': 'Password tidak boleh kosong',
    'string.min': 'Password minimal 6 karakter',
    'string.max': 'Password maksimal 100 karakter',
  }),
})
  .or('name', 'fullname', 'username', 'password')
  .messages({
    'object.missing': 'Minimal satu field (nama lengkap, username, atau password) harus diisi',
  })
  .options({ abortEarly: false });
