# Web nueva · Diligencias de Prevención (GitHub)

Archivos incluidos para subir a tu repositorio:
- `index.html`: interfaz con acceso privado mediante Supabase Auth (misma cuenta que la web del Parte Operativo).
- `app.js`: lógica de diligencias/informes, OCR local, Gemini, exportación `.docx` y sincronización de borradores con Supabase (`diligencias_borradores`) + respaldo en `localStorage`.
- `supabase_diligencias_borradores.sql`: script SQL para crear la tabla protegida por RLS en tu proyecto de Supabase.

Nota: no incluye `style.css` porque no se adjuntó en la conversación; conserva el `style.css` que ya tengas en tu repositorio.
