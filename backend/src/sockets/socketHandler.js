module.exports = (io) => {
  // Store connected users and active rooms/classes
  const connectedUsers = new Map();
  const classes = new Map(); // Map of classId -> { teacherId, students: [], screenShareData: null }

  io.on('connection', (socket) => {
    console.log(`User connected: ${socket.id}`);

    // User joins the platform
    socket.on('join_platform', ({ role, name, id }) => {
      connectedUsers.set(socket.id, { role, name, id, socketId: socket.id, focusScore: 100 });
      console.log(`${role} joined: ${name}`);
    });

    // Student joins a specific class
    socket.on('join_class', ({ classId }) => {
      socket.join(classId);
      if (!classes.has(classId)) {
        classes.set(classId, { students: new Set() });
      }
      classes.get(classId).students.add(socket.id);

      // Notify class
      io.to(classId).emit('student_joined', { studentId: socket.id, user: connectedUsers.get(socket.id) });
      console.log(`${socket.id} joined class ${classId}`);

      // If teacher is already there, tell student
      const classData = classes.get(classId);
      if (classData && classData.teacherId) {
        socket.emit('class_started', { teacherId: classData.teacherId });
      }
    });

    // Teacher starts class
    socket.on('start_class', ({ classId }) => {
      socket.join(classId);
      if (!classes.has(classId)) {
        classes.set(classId, { teacherId: socket.id, students: new Set() });
      } else {
        classes.get(classId).teacherId = socket.id;
      }
      io.to(classId).emit('class_started', { teacherId: socket.id });
    });

    /* --- WebRTC Signaling --- */
    socket.on('request_stream', ({ teacherId }) => {
      io.to(teacherId).emit('request_stream', { studentId: socket.id });
    });

    socket.on('stream_started', ({ classId }) => {
      socket.to(classId).emit('stream_started');
    });

    socket.on('offer', (data) => {
      io.to(data.target).emit('offer', {
        sdp: data.sdp,
        sender: socket.id
      });
    });

    socket.on('answer', (data) => {
      io.to(data.target).emit('answer', {
        sdp: data.sdp,
        sender: socket.id
      });
    });

    socket.on('ice_candidate', (data) => {
      io.to(data.target).emit('ice_candidate', {
        candidate: data.candidate,
        sender: socket.id
      });
    });

    /* --- Focus Tracking --- */
    socket.on('focus_update', ({ classId, focusData }) => {
      const user = connectedUsers.get(socket.id);
      if (user) {
        user.focusScore = focusData.score;
        const classData = classes.get(classId);
        if (classData && classData.teacherId) {
          io.to(classData.teacherId).emit('student_focus_update', {
            studentId: socket.id,
            focusScore: focusData.score,
            alerts: focusData.alerts
          });
        }
      }
    });

    socket.on('distraction_alert', ({ classId, alertType }) => {
      const classData = classes.get(classId);
      if (classData && classData.teacherId) {
        io.to(classData.teacherId).emit('distraction_alert', {
          studentId: socket.id,
          studentName: connectedUsers.get(socket.id)?.name || 'Unknown',
          alertType
        });
      }
    });

    /* --- Content Sharing & Quizzes --- */
    socket.on('share_content', ({ classId, content }) => {
      socket.to(classId).emit('receive_content', content);
    });

    socket.on('start_quiz', ({ classId, quizData }) => {
      socket.to(classId).emit('quiz_started', quizData);
    });

    socket.on('submit_quiz', ({ classId, result }) => {
      const classData = classes.get(classId);
      if (classData && classData.teacherId) {
        io.to(classData.teacherId).emit('quiz_result', {
          studentId: socket.id,
          studentName: connectedUsers.get(socket.id)?.name,
          result
        });
      }
    });

    // Disconnect
    socket.on('disconnect', () => {
      console.log(`User disconnected: ${socket.id}`);
      connectedUsers.delete(socket.id);

      for (const [classId, classData] of classes.entries()) {
        if (classData.students && classData.students.has(socket.id)) {
          classData.students.delete(socket.id);
          io.to(classId).emit('student_left', { studentId: socket.id });
        }
        if (classData.teacherId === socket.id) {
          classData.teacherId = null;
          io.to(classId).emit('teacher_disconnected');
        }
      }
    });
  });
};
