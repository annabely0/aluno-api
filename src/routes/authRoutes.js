import express from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import Usuario from '../models/Usuario.js';
import enviarEmail from '../services/emailService.js'; // Importar 

const router = express.Router();

router.post('/registro', async (req, res) => {
    try {
        const { nome, email, senha } = req.body;
        const novoUsuario = new Usuario({ nome, email, senha });
        await novoUsuario.save();
        // Enviar e-mail de boas-vindas 
        const assunto = 'Bem-vindo à nossa API de Tarefas!';
        const corpo = `<h1>Olá, ${nome}!</h1><p>Seu cadastro foi realizado com sucesso.</p>`;
        await enviarEmail(email, assunto, corpo);
        res.status(201).json({ mensagem: 'Usuário registrado com sucesso!' });
    } catch (err) {
        res.status(400).json({ erro: err.message });
    }
});
// ... outras rotas 
export default router;  