const express = require('express');
const http = require('http');
const { Server } = require("socket.io");
const { Client } = require('pg');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*", // تسمح بالاتصال من أي مكان
    methods: ["GET", "POST"]
  }
});

// المنفذ (يأخذه من البيئة أو 3000 بشكل افتراضي)
const PORT = process.env.PORT || 3000;

// اتصال قاعدة البيانات (معلومات الاتصال من صورتك)
const dbConfig = {
  user: 'postgres',
  host: '127.0.0.1',
  database: 'hrb', // أو أي قاعدة بيانات أخرى
  password: 'password_here', // ضع كلمة المرور هنا
  port: 5432,
};

const db = new Client(dbConfig);

// التوصيل بقاعدة البيانات
db.connect();

// عندما يتصل أي عميل (واجهة المستخدم) بالسيرفر
io.on('connection', (socket) => {
  console.log(`✅ مستخدم جديد متصل: ${socket.id}`);

  // دالة لإرسال البيانات الحية
  const sendLiveData = async () => {
    try {
      // مثال لجلب بيانات حقيقية من قاعدة البيانات
      const res = await db.query('SELECT NOW() as current_time, * FROM your_table_name LIMIT 5'); 
      
      // إرسال البيانات للعميل عبر WebSocket
      socket.emit('live-data', res.rows);
    } catch (err) {
      console.error('خطأ في قاعدة البيانات:', err);
    }
  };

  // إرسال البيانات كل 3 ثواني (ليكون لايف)
  const interval = setInterval(sendLiveData, 3000);

  // عند انقطاع اتصال العميل
  socket.on('disconnect', () => {
    clearInterval(interval);
    console.log(`🔴 مستخدم قطع الاتصال: ${socket.id}`);
  });
});

// تشغيل السيرفر
server.listen(PORT, () => {
  console.log(`🚀 السيرفر يعمل على المنفذ: ${PORT}`);
});
