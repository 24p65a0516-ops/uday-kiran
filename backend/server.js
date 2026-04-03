const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const cors = require('cors');
require('dotenv').config();
const { OpenAI } = require('openai');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

app.use(cors());
app.use(express.json());

// Initialize OpenAI conditionally
let openai;
if (process.env.OPENAI_API_KEY) {
  openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
} else {
  console.warn('WARNING: OPENAI_API_KEY is not defined in .env');
}

// Database Connection
if (process.env.MONGODB_URI) {
  mongoose.connect(process.env.MONGODB_URI)
    .then(() => console.log('Connected to MongoDB'))
    .catch(err => console.error('MongoDB connection error:', err));
} else {
  console.log('No MONGODB_URI provided. Skipping MongoDB connection (in-memory demo mode).');
}

// Simple Route
app.get('/api/status', (req, res) => {
  res.json({ message: 'AI Focus Learning API is running' });
});

// AI Chatbot Route
app.post('/api/ai/chat', async (req, res) => {
  try {
    const { prompt } = req.body;
    if (!openai) {
      return res.status(500).json({ error: 'OpenAI API not configured on server' });
    }
    
    const response = await openai.chat.completions.create({
      model: 'gpt-3.5-turbo',
      messages: [
        { role: 'system', content: 'You are an intelligent AI assistant integrated into a focus-first learning platform. Provide concise, helpful, and encouraging answers to the student.' },
        { role: 'user', content: prompt }
      ]
    });
    
    res.json({ reply: response.choices[0].message.content });
  } catch (error) {
    console.error('AI Chat Error:', error);
    res.status(500).json({ error: 'Failed to fetch AI response' });
  }
});

// Socket.io handlers
require('./src/sockets/socketHandler')(io);

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
