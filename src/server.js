const path = require("path");
const fs = require("fs/promises");
const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const { v4: uuidv4 } = require("uuid");

// Load environment variables
dotenv.config();

const PORT = process.env.PORT || 3000;
const WORKFLOW_ID = process.env.WORKFLOW_ID;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const CHATKIT_API_BASE = process.env.CHATKIT_API_BASE || "https://api.openai.com/v1";
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "*";

const app = express();

// Basic CORS: allow comma-separated list or wildcard
const corsOrigins = ALLOWED_ORIGIN === "*"
  ? true
  : ALLOWED_ORIGIN.split(",").map((entry) => entry.trim());
app.use(cors({ origin: corsOrigins }));

app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "public")));

const leadsFilePath = path.join(__dirname, "..", "data", "leads.json");

async function ensureLeadsFile() {
  try {
    await fs.access(leadsFilePath);
  } catch (err) {
    // Create file if missing
    await fs.mkdir(path.dirname(leadsFilePath), { recursive: true });
    await fs.writeFile(leadsFilePath, "[]\n", "utf-8");
  }
}

async function readLeads() {
  await ensureLeadsFile();
  const content = await fs.readFile(leadsFilePath, "utf-8");
  try {
    const parsed = JSON.parse(content);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    return [];
  }
}

async function saveLeads(leads) {
  await fs.writeFile(leadsFilePath, JSON.stringify(leads, null, 2));
}

// Mock availability slots
const availability = [
  { date: "2025-06-20", slots: ["11:00 visita Palacio", "17:00 visita Jardines"] },
  { date: "2025-07-05", slots: ["10:30 visita general", "16:00 visita Invernadero"] },
  { date: "2025-07-12", slots: ["12:00 visita Palacio", "18:30 visita Jardines"] }
];

app.get("/.well-known/openai-domain-verification", (_req, res) => {
  res.send("domain_pk_692713faf3248196955da2848854992905157f9487678596");
});

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.get("/api/config", (_req, res) => {
  res.json({ workflowId: WORKFLOW_ID || null, apiBase: CHATKIT_API_BASE });
});

app.get("/api/availability", (req, res) => {
  const { date } = req.query;
  const normalizedDate = date ? String(date).slice(0, 10) : null;
  const data = normalizedDate
    ? availability.filter((entry) => entry.date === normalizedDate)
    : availability;
  res.json({ items: data });
});

app.get("/api/leads", async (_req, res) => {
  try {
    const leads = await readLeads();
    res.json({ items: leads });
  } catch (error) {
    res.status(500).json({ error: "Cannot read leads" });
  }
});

app.post("/api/leads", async (req, res) => {
  const {
    nombre,
    email,
    telefono,
    tipo_evento,
    fecha_solicitada,
    numero_invitados,
    comentario_extra,
    estado = "pendiente"
  } = req.body || {};

  if (!nombre || !email || !tipo_evento) {
    return res.status(400).json({
      error: "nombre, email y tipo_evento son obligatorios"
    });
  }

  try {
    const leads = await readLeads();
    const newLead = {
      id: uuidv4(),
      creado_en: new Date().toISOString(),
      nombre,
      email,
      telefono: telefono || null,
      tipo_evento,
      fecha_solicitada: fecha_solicitada || null,
      numero_invitados: Number.isFinite(Number(numero_invitados)) ? Number(numero_invitados) : numero_invitados || null,
      comentario_extra: comentario_extra || null,
      estado
    };

    leads.push(newLead);
    await saveLeads(leads);

    res.status(201).json({ item: newLead });
  } catch (error) {
    res.status(500).json({ error: "No se pudo guardar el lead" });
  }
});

app.post("/api/chatkit/session", async (req, res) => {
  if (!OPENAI_API_KEY || !WORKFLOW_ID) {
    return res.status(500).json({ error: "Faltan OPENAI_API_KEY o WORKFLOW_ID en el servidor" });
  }

  const { name, email, phone, eventType } = req.body || {};
  const userId = req.body?.userId || uuidv4();

  const stateVariables = {};
  if (name) stateVariables.name = name;
  if (email) stateVariables.email = email;
  if (phone) stateVariables.phone = phone;
  if (eventType) stateVariables.eventType = eventType;

  const payload = {
    user: userId,
    workflow: {
      id: WORKFLOW_ID,
      state_variables: stateVariables
    },
    expires_after: {
      anchor: "created_at",
      seconds: 600 // max 10 minutos según API
    }
  };

  try {
    const response = await fetch(`${CHATKIT_API_BASE}/chatkit/sessions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        "OpenAI-Beta": "chatkit_beta=v1"
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errorText = await response.text();
      return res.status(response.status).json({
        error: "Error creando sesión de ChatKit",
        detail: errorText
      });
    }

    const data = await response.json();
    return res.json({
      clientSecret: data.client_secret,
      sessionId: data.id,
      userId
    });
  } catch (error) {
    res.status(500).json({ error: "No se pudo crear la sesión de ChatKit" });
  }
});

app.use((req, res) => {
  res.status(404).json({ error: "Ruta no encontrada" });
});

app.listen(PORT, () => {
  console.log(`Servidor escuchando en http://localhost:${PORT}`);
});
