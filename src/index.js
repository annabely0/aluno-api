import express from "express";
import mongoose from "mongoose";
import dotenv from "dotenv";
import os from "os";
import process from "process";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import multer from "multer";
import swaggerUi from "swagger-ui-express";
import swaggerJsdoc from "swagger-jsdoc";
import 'express-async-errors'; // Importar no topo 
import logger from "./config/logger.js";


dotenv.config();

const app = express();
app.use(express.json());

const swaggerOptions = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "API Gerenciador de Tarefas",
      version: "1.0.0",
      description: "Documentação da API"
    }
  },
  apis: ["./index.js"]
};

const swaggerSpec = swaggerJsdoc(swaggerOptions);

app.use(
  "/api-docs",
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec)
);

app.use(express.json());
app.use("/uploads", express.static("uploads"));

const port = Number(process.env.PORT || 3000);
const host = "0.0.0.0"; // garante bind externo no container
const uri = process.env.MONGODB_URI || "mongodb://localhost:27017/curso";
const JWT_SECRET = "minha_chave_secreta";

// Logs úteis
console.log("[BOOT] NODE_ENV=%s, PORT=%s, MONGODB_URI=%s", process.env.NODE_ENV, port, uri);

// Tolerante a falhas: tenta conectar, mas não derruba o servidor se falhar
(async () => {
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 2000 });
    console.log("[MONGO] Conectado com sucesso.");
  } catch (err) {
    console.error("[MONGO] Falha ao conectar:", err?.message || err);
  }
})();

const usuarioSchema = new mongoose.Schema({
  nome: {
    type: String,
    required: true
  },
  email: {
    type: String,
    required: true,
    unique: true
  },
  senha: {
    type: String,
    required: true
  }
});

const Usuario = mongoose.model("Usuario", usuarioSchema);

const tarefaSchema = new mongoose.Schema({
  titulo: {
    type: String,
    required: true,
    trim: true,
    minlength: 3
  },
  concluida: {
    type: Boolean,
    default: false
  },
  usuario: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Usuario",
    required: true
  },
  anexo: {
    type: String
  },
  anexos: [{
    type: String
  }]
});

const Tarefa = mongoose.model("Tarefa", tarefaSchema);

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, "uploads/");
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + "-" + file.originalname);
  }
});

const upload = multer({ storage });


function autenticar(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    return res.status(401).json({
      erro: "Token não informado"
    });
  }

  const token = authHeader.split(" ")[1];

  try {
    const dados = jwt.verify(token, JWT_SECRET);

    req.usuarioId = dados.id;

    next();
  } catch {
    return res.status(401).json({
      erro: "Token inválido"
    });
  }
}

// Endpoint de diagnóstico completo
app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    ts: Date.now(),
    node: process.version,
    pid: process.pid,
    platform: os.platform(),
    arch: os.arch(),
    uptime: process.uptime(),
    cwd: process.cwd(),
    env: {
      NODE_ENV: process.env.NODE_ENV,
      PORT: process.env.PORT,
      MONGODB_URI: process.env.MONGODB_URI,
    },
    mongoReady: mongoose.connection.readyState, // 0=disconnected, 1=connected, 2=connecting, 3=disconnecting
  });
});

// Rota raiz simples (ajuda a testar no navegador)
app.get("/", (_req, res) => {
  res.send(`<html><body>
    <h1>API Gerenciador de Tarefas</h1>
    <p>Status em <a href="/health">/health</a></p>
  </body></html>`);
});

// Handlers globais para não derrubar o processo
process.on("unhandledRejection", (err) => {
  console.error("[UNHANDLED REJECTION]", err);
});
process.on("uncaughtException", (err) => {
  console.error("[UNCAUGHT EXCEPTION]", err);
});
app.post("/tarefas", autenticar, async (req, res) => {
  try {
    const tarefa = await Tarefa.create({
      titulo: req.body.titulo,
      concluida: req.body.concluida,
      usuario: req.usuarioId
    });
    res.status(201).json(tarefa);
  } catch (erro) {
    res.status(400).json({ erro: erro.message });
  }
});

app.get("/tarefas", autenticar, async (req, res) => {
  const tarefas = await Tarefa.find({
    usuario: req.usuarioId
  }).populate("usuario");
  res.json(tarefas);
});

app.get("/tarefas/:id", autenticar, async (req, res) => {
  try {
    const tarefa = await Tarefa.findOne({
      _id: req.params.id,
      usuario: req.usuarioId
    }).populate("usuario");

    if (!tarefa) {
      return res.status(404).json({ erro: "Tarefa não encontrada" });
    }

    res.json(tarefa);
  } catch {
    res.status(400).json({ erro: "ID inválido" });
  }
});

app.put("/tarefas/:id", autenticar, async (req, res) => {
  try {
    const tarefa = await Tarefa.findOneAndUpdate(
      {
        _id: req.params.id,
        usuario: req.usuarioId
      },
      req.body,
      { new: true }
    );

    if (!tarefa) {
      return res.status(404).json({ erro: "Tarefa não encontrada" });
    }

    res.json(tarefa);
  } catch {
    res.status(400).json({ erro: "Erro ao atualizar tarefa" });
  }
});

app.delete("/tarefas/:id", autenticar, async (req, res) => {
  try {
    const tarefa = await Tarefa.findOneAndDelete({
      _id: req.params.id,
      usuario: req.usuarioId
    });

    if (!tarefa) {
      return res.status(404).json({ erro: "Tarefa não encontrada" });
    }

    res.json({ mensagem: "Tarefa removida com sucesso" });
  } catch {
    res.status(400).json({ erro: "Erro ao remover tarefa" });
  }
});

app.post("/usuarios", async (req, res) => {
  try {
    const usuario = await Usuario.create(req.body);
    res.status(201).json(usuario);
  } catch (erro) {
    res.status(400).json({ erro: erro.message });
  }
});

app.get("/usuarios", async (_req, res) => {
  const usuarios = await Usuario.find();
  res.json(usuarios);
});

app.get("/usuarios/:id", async (req, res) => {
  try {
    const usuario = await Usuario.findById(req.params.id);

    if (!usuario) {
      return res.status(404).json({ erro: "Usuário não encontrado" });
    }

    res.json(usuario);
  } catch {
    res.status(400).json({ erro: "ID inválido" });
  }
});

app.put("/usuarios/:id", async (req, res) => {
  try {
    const usuario = await Usuario.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true }
    );

    if (!usuario) {
      return res.status(404).json({ erro: "Usuário não encontrado" });
    }

    res.json(usuario);
  } catch {
    res.status(400).json({ erro: "Erro ao atualizar usuário" });
  }
});

app.delete("/usuarios/:id", async (req, res) => {
  try {
    const usuario = await Usuario.findByIdAndDelete(req.params.id);

    if (!usuario) {
      return res.status(404).json({ erro: "Usuário não encontrado" });
    }

    res.json({ mensagem: "Usuário removido com sucesso" });
  } catch {
    res.status(400).json({ erro: "Erro ao remover usuário" });
  }
});

app.post("/auth/registro", async (req, res) => {
  try {
    const { nome, email, senha } = req.body;

    const senhaHash = await bcrypt.hash(senha, 10);

    const usuario = await Usuario.create({
      nome,
      email,
      senha: senhaHash
    });

    res.status(201).json(usuario);
  } catch (erro) {
    res.status(400).json({ erro: erro.message });
  }
});

app.post("/auth/login", async (req, res) => {
  try {
    const { email, senha } = req.body;

    const usuario = await Usuario.findOne({ email });

    if (!usuario) {
      return res.status(401).json({
        erro: "Credenciais inválidas"
      });
    }

    const senhaValida = await bcrypt.compare(
      senha,
      usuario.senha
    );

    if (!senhaValida) {
      return res.status(401).json({
        erro: "Credenciais inválidas"
      });
    }

    const token = jwt.sign(
      { id: usuario._id },
      JWT_SECRET,
      { expiresIn: "1h" }
    );

    res.json({ token });
  } catch (erro) {
    res.status(500).json({ erro: erro.message });
  }
});

app.post(
  "/tarefas/:id/upload",
  autenticar,
  upload.single("arquivo"),
  async (req, res) => {
    try {
      const tarefa = await Tarefa.findOneAndUpdate(
        {
          _id: req.params.id,
          usuario: req.usuarioId
        },
        {
          anexo: req.file.filename
        },
        {
          new: true
        }
      );

      res.json(tarefa);
    } catch (erro) {
      res.status(400).json({
        erro: erro.message
      });
    }
  }
);

app.post(
  "/tarefas/:id/uploads",
  autenticar,
  upload.array("arquivos", 5),
  async (req, res) => {
    try {

      const nomesArquivos =
        req.files.map(file => file.filename);

      const tarefa = await Tarefa.findOneAndUpdate(
        {
          _id: req.params.id,
          usuario: req.usuarioId
        },
        {
          anexos: nomesArquivos
        },
        {
          new: true
        }
      );

      res.json(tarefa);

    } catch (erro) {
      res.status(400).json({
        erro: erro.message
      });
    }
  }
);

app.use((err, req, res, next) => {
  logger.error(`${req.method} ${req.originalUrl} - ${err.message}`);
  res.status(500).json({
    erro: 'Ocorreu um erro inesperado no servidor.' }); 
});

  app.listen(port, host, () => {
    console.log(`[BOOT] Servidor ouvindo em http://${host}:${port}`);
  });
