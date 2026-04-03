import React, { useState } from 'react';
import { BrowserRouter, Routes, Route, useNavigate } from 'react-router-dom';
import { SocketProvider } from './context/SocketContext';
import Home from './pages/Home';
import StudentDashboard from './pages/StudentDashboard';
import TeacherDashboard from './pages/TeacherDashboard';

function App() {
  return (
    <SocketProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/student/:classId" element={<StudentDashboard />} />
          <Route path="/teacher/:classId" element={<TeacherDashboard />} />
        </Routes>
      </BrowserRouter>
    </SocketProvider>
  );
}

export default App;
