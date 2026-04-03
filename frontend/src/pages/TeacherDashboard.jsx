import React, { useEffect, useState, useRef } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import { useSocket } from '../context/SocketContext';

const rtcConfig = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

const TeacherDashboard = () => {
  const { classId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const socket = useSocket();
  const name = location.state?.name || 'Teacher';
  
  const [students, setStudents] = useState(new Map());
  const [studentStreams, setStudentStreams] = useState(new Map());
  const [alerts, setAlerts] = useState([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const peerConnectionsRef = useRef({});

  useEffect(() => {
    if (!socket) return;

    socket.emit('join_platform', { role: 'teacher', name, id: socket.id });
    socket.emit('start_class', { classId });

    socket.on('student_joined', ({ studentId, user }) => {
      setStudents(prev => {
        const newMap = new Map(prev);
        newMap.set(studentId, { ...user, focusScore: 100 });
        return newMap;
      });
    });

    socket.on('student_left', ({ studentId }) => {
      setStudents(prev => {
        const newMap = new Map(prev);
        newMap.delete(studentId);
        return newMap;
      });
      setStudentStreams(prev => {
        const newMap = new Map(prev);
        newMap.delete(studentId);
        return newMap;
      });
      if (peerConnectionsRef.current[studentId]) {
        peerConnectionsRef.current[studentId].close();
        delete peerConnectionsRef.current[studentId];
      }
    });

    socket.on('student_focus_update', ({ studentId, focusScore }) => {
      setStudents(prev => {
        const newMap = new Map(prev);
        if (newMap.has(studentId)) {
          const student = newMap.get(studentId);
          newMap.set(studentId, { ...student, focusScore });
        }
        return newMap;
      });
    });

    socket.on('distraction_alert', (alert) => {
      setAlerts(prev => [{ ...alert, time: new Date().toLocaleTimeString() }, ...prev].slice(0, 10));
    });

    // WebRTC: Handle incoming request from student for a stream
    socket.on('request_stream', async ({ studentId }) => {
      if (!streamRef.current) return;

      const pc = new RTCPeerConnection(rtcConfig);
      peerConnectionsRef.current[studentId] = pc;

      // Add teacher stream to PC
      streamRef.current.getTracks().forEach(track => {
        pc.addTrack(track, streamRef.current);
      });

      // Receive student stream from PC
      pc.ontrack = (event) => {
        setStudentStreams(prev => {
          const newMap = new Map(prev);
          newMap.set(studentId, event.streams[0]);
          return newMap;
        });
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit('ice_candidate', { target: studentId, candidate: event.candidate });
        }
      };

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit('offer', { target: studentId, sdp: pc.localDescription });
      } catch (e) {
        console.error('Error establishing connection with student.', e);
      }
    });

    socket.on('answer', async ({ sender, sdp }) => {
      const pc = peerConnectionsRef.current[sender];
      if (pc) {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      }
    });

    socket.on('ice_candidate', async ({ sender, candidate }) => {
      const pc = peerConnectionsRef.current[sender];
      if (pc && candidate) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (e) {
          console.error('Error adding ICE candidate', e);
        }
      }
    });

    return () => {
      socket.off('student_joined');
      socket.off('student_left');
      socket.off('student_focus_update');
      socket.off('distraction_alert');
      socket.off('request_stream');
      socket.off('answer');
      socket.off('ice_candidate');
    };
  }, [socket, classId, name]);

  const startStream = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setIsStreaming(true);
      socket.emit('stream_started', { classId });
    } catch (err) {
      console.error('Error accessing media devices.', err);
    }
  };

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsStreaming(false);

    Object.keys(peerConnectionsRef.current).forEach(sid => {
      peerConnectionsRef.current[sid].close();
    });
    peerConnectionsRef.current = {};
    setStudentStreams(new Map());
  };

  const getFocusColor = (score) => {
    if (score > 80) return 'var(--success)';
    if (score > 50) return 'var(--warning)';
    return 'var(--danger)';
  };

  return (
    <div className="app-container">
      <header className="nav-header">
        <div className="brand">FocusLearn Teacher</div>
        <div className="flex items-center gap-4">
          <span className="mode-badge">Class ID: {classId}</span>
          <button className="btn btn-danger" onClick={() => { stopStream(); navigate('/'); }}>End Class</button>
        </div>
      </header>

      <main className="dashboard-grid">
        <div className="main-content">
          <div className="glass-panel">
            <div className="flex justify-between items-center mb-4">
              <h2>Live Broadcast (You)</h2>
              {!isStreaming ? (
                <button className="btn btn-primary" onClick={startStream}>Start Video Stream</button>
              ) : (
                <button className="btn btn-danger" onClick={stopStream}>Stop Stream</button>
              )}
            </div>
            <div className="video-container" style={{ maxHeight: '400px' }}>
              <video ref={videoRef} autoPlay muted playsInline></video>
              {!isStreaming && (
                <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#000', zIndex: 10 }}>
                  <span style={{ color: '#555' }}>Camera is off. Click "Start Video Stream" to broadcast.</span>
                </div>
              )}
            </div>
          </div>

          <div className="glass-panel" style={{ flex: 1 }}>
            <h2>Student Video Feeds ({Array.from(students.values()).length})</h2>
            <div className="mt-4" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '16px' }}>
               {Array.from(students.values()).length === 0 ? (
                  <p className="text-muted text-sm col-span-full">Waiting for students to join...</p>
                ) : (
                   Array.from(students.values()).map(student => {
                     const stream = studentStreams.get(student.socketId);
                     return (
                      <div key={student.socketId} style={{ background: 'rgba(255,255,255,0.05)', borderRadius: '12px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontWeight: 500, fontSize: '14px' }}>{student.name}</span>
                          <span style={{ fontSize: '12px', color: getFocusColor(student.focusScore), display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: getFocusColor(student.focusScore) }}></div>
                            {student.focusScore}%
                          </span>
                        </div>
                        <div style={{ width: '100%', aspectRatio: '16/9', background: '#000', borderRadius: '8px', overflow: 'hidden', position: 'relative' }}>
                          <video 
                             autoPlay 
                             playsInline 
                             muted // Muted to prevent echo loop on teacher side
                             style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }}
                             ref={el => { if(el && stream) el.srcObject = stream; }}
                          />
                          {!stream && (
                            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.4)' }}>Connecting...</span>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                   })
                )}
            </div>
          </div>
        </div>

        <div className="sidebar">
          <div className="glass-panel" style={{ flex: 1 }}>
            <h2>Real-time Alerts</h2>
            <div className="mt-4" style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '600px', overflowY: 'auto' }}>
              {alerts.length === 0 ? (
                <p className="text-muted">No distractions detected.</p>
              ) : (
                alerts.map((alert, i) => (
                  <div key={i} style={{ padding: '12px', background: 'rgba(239, 68, 68, 0.1)', borderLeft: '4px solid var(--danger)', borderRadius: '4px' }}>
                    <strong>{alert.studentName}</strong>: {alert.alertType} <span className="text-muted text-sm" style={{ float: 'right' }}>{alert.time}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

export default TeacherDashboard;
