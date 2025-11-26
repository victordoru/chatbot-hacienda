# Chatbot Hacienda Nadales (demo local)

Base local para probar un chatbot conectado a **Agent Builder** (OpenAI), **ChatKit** y una base de conocimiento vía **File Search / Vector Store**. Incluye:

- Backend Express para crear sesiones de ChatKit y registrar leads en JSON local.
- Frontend HTML sencillo que monta el widget de ChatKit desde CDN.
- Prompts recomendados y flujo sugerido para Agent Builder.
- Guía para conectar el workflow a tu RAG y para incrustar el chat en WordPress.

## Stack elegido
- **Node.js + Express**: ligero, fácil de integrar con ChatKit y de desplegar detrás de WordPress o cualquier hosting.
- **HTML/JS plano** para el widget: más simple para pruebas locales y para replicar en WordPress con snippet. (En README se describe la alternativa React con `@openai/chatkit-react`).

## Estructura
```
├── src/server.js            # API local: sesiones ChatKit, leads, disponibilidad mock
├── public/index.html        # Demo del widget ChatKit (frontend plano)
├── data/leads.json          # Persistencia local en disco
├── config/system-prompts.md # Prompts recomendados para Agent Builder / ChatKit
├── .env.example             # Variables de entorno
```

## Requisitos previos
- Node 18+ y npm.
- Clave `OPENAI_API_KEY` válida en la misma organización/proyecto que tu workflow de Agent Builder.
- Un workflow publicado en Agent Builder (obtén `WORKFLOW_ID`).

## Puesta en marcha local
1) Instalar dependencias
```bash
npm install
```

2) Copiar variables de entorno
```bash
cp .env.example .env
# Edita .env con tu OPENAI_API_KEY y WORKFLOW_ID
```

3) Arrancar servidor + frontend
```bash
npm run dev   # nodemon
# o
npm start
```
Abre http://localhost:3000 y pulsa “Iniciar chat”.

## Variables de entorno
- `PORT` (opcional): puerto del backend, por defecto 3000.
- `OPENAI_API_KEY` (requerida): API Key de OpenAI.
- `WORKFLOW_ID` (requerida): id del workflow publicado en Agent Builder (`wf_...`).
- `CHATKIT_API_BASE` (opcional): `https://api.openai.com/v1` por defecto.
- `ALLOWED_ORIGIN` (opcional): dominios permitidos para CORS. Por defecto `*`. Usa lista separada por comas en producción.

## API local
- `GET /health` → `{ status: "ok" }`
- `GET /api/config` → expone `workflowId` y `apiBase` (no devuelve la API key).
- `POST /api/chatkit/session`
  - Body opcional: `{ name, email, phone, eventType, userId }`
  - Devuelve `{ clientSecret, sessionId, userId }` para inicializar ChatKit.
- `GET /api/availability?date=YYYY-MM-DD` → slots mock de ejemplo.
- `GET /api/leads` → lista de leads en `data/leads.json`.
- `POST /api/leads`
  - Body: `{ nombre*, email*, tipo_evento*, telefono?, fecha_solicitada?, numero_invitados?, comentario_extra?, estado? }`
  - Guarda en `data/leads.json` y devuelve `{ item }`.

## Frontend (public/index.html)
- Usa el script CDN `https://cdn.platform.openai.com/deployments/chatkit/chatkit.js`.
- Obtiene `workflowId` desde `/api/config` y `clientSecret` desde `/api/chatkit/session`.
- Monta `new window.ChatKit({ clientSecret, workflowId, theme, introMessage })` dentro de `#chat-container`.
- Personaliza tono/intro en el archivo y en `config/system-prompts.md`.

### Alternativa React (no incluida en el código)
1. Instala `@openai/chatkit-react`.
2. Crea un provider `<ChatKitProvider getClientSecret={fetch('/api/chatkit/session')...} workflowId={process.env.NEXT_PUBLIC_CHATKIT_WORKFLOW_ID} >`.
3. Usa `<ChatKit />` en tu página. El endpoint `/api/chatkit/session` de este proyecto sigue el patrón oficial y sirve igual.

## Configurar RAG (vector store + File Search) en OpenAI
1. Crea el vector store en tu cuenta (CLI/SDK o UI). Ejemplo Python:
```python
from openai import OpenAI
client = OpenAI()
vs = client.vector_stores.create(name="Hacienda Nadales")
client.vector_stores.files.upload_and_poll(
    vector_store_id=vs.id,
    file="/ruta/a/documento.pdf"
)
```
2. En Agent Builder, añade un nodo **File Search** y selecciona ese vector store.
3. Conecta File Search al agente principal y habilita citas (si el UI lo soporta) para respuestas basadas en documentos.
4. Sube tus PDFs/Markdown con tarifas, políticas, espacios, etc. El asistente solo debe responder con esa información.

## Flujo recomendado en Agent Builder
1. **Nodo inicial** (agent) con el mensaje de sistema de `config/system-prompts.md`.
2. **Nodo File Search** conectado al vector store de Hacienda Nadales.
3. **Herramientas**:
   - `consultar_disponibilidad` → llama a `GET https://<tu-backend>/api/availability`.
   - `registrar_lead` → llama a `POST https://<tu-backend>/api/leads` con los campos recopilados.
4. **Condicionales** (opcional): clasificador de intención (info, disponibilidad, reserva) y ramificar a File Search o a las herramientas.
5. **Nodo de respuesta**: resume en tono humano, confirma si se guardan datos y ofrece siguiente paso.

## Onboarding y tono (resumen)
- Primer mensaje: preséntate y pide nombre + email + tipo de evento; teléfono opcional.
- Pide consentimiento para guardar datos para seguimiento.
- Usa la base documental; no inventes precios. Si faltan datos, dilo y sugiere que el equipo contacte.
- Acciones clave: mostrar disponibilidad mock, registrar solicitud/lead.

## WordPress: dos caminos

### 1) Snippet HTML/JS (manual)
- Despliega este backend en un dominio accesible (ej. `api.midominio.com`).
- En WordPress añade un bloque “HTML personalizado” con:
```html
<script src="https://cdn.platform.openai.com/deployments/chatkit/chatkit.js" async></script>
<div id="chat-container"></div>
<script>
  async function startChat() {
    const session = await fetch('https://api.midominio.com/api/chatkit/session', { method: 'POST' }).then(r => r.json());
    const chat = new window.ChatKit({
      clientSecret: session.clientSecret,
      workflowId: 'wf_XXXXXXXX',
      theme: { colorMode: 'light', brandColor: '#2d6a4f' }
    });
    chat.mount('#chat-container');
  }
  document.addEventListener('DOMContentLoaded', startChat);
</script>
```
- Asegúrate de que tu dominio y el de WordPress estén en la allowlist de seguridad de OpenAI. Ajusta CORS (`ALLOWED_ORIGIN`).

### 2) Plugins ChatKit/AgentKit
- Plugins como **BitBloom Chatbot for ChatKit** o **Forerunner WordPress OpenAI ChatKit Agent Builder** permiten pegar tu `workflow_id` y una clave pública de dominio.
- Pasos típicos:
  1. Instala y activa el plugin.
  2. Define `OPENAI_API_KEY` en `wp-config.php` (server-side, no público).
  3. Pega `workflow_id` y la domain public key / allowlist del dashboard de OpenAI.
  4. Inserta el shortcode del plugin en la página deseada.
- Este backend sigue siendo útil para exponer endpoints de disponibilidad y registro de leads que el workflow puede consumir.

## Endpoints para herramientas del agente
- **Consultar disponibilidad**: `GET https://<tu-backend>/api/availability?date=YYYY-MM-DD` → devuelve `{ items: [{ date, slots: [] }] }`.
- **Registrar lead**: `POST https://<tu-backend>/api/leads` con los campos del usuario. Devuelve `id` de confirmación.
- Puedes mapear estos endpoints desde nodos de herramienta o MCP en Agent Builder.

## Personalización
- Edita `config/system-prompts.md` para ajustar tono y reglas.
- Cambia colores/intro en `public/index.html` (`theme.brandColor`, `introMessage`).
- Ajusta disponibilidad mock en `src/server.js` o conecta tu calendario real.

## Notas
- `OPENAI_API_KEY` nunca debe enviarse al navegador; solo el `client_secret` generado por `/api/chatkit/session`.
- El almacenamiento en `data/leads.json` es solo para pruebas. Usa una base de datos real en producción.
- Si actualizan la API de ChatKit, ajusta el endpoint de `/api/chatkit/session` al formato oficial (este ejemplo usa POST `chatkit/sessions`).
