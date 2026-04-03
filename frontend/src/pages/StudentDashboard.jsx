import React, { useEffect, useState, useRef } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import { useSocket } from '../context/SocketContext';
import AIChatbot from '../components/AIChatbot';
import FocusMonitor from '../components/FocusMonitor';

const rtcConfig = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

const StudentDashboard = () => {
  const { classId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const socket = useSocket();
  const name = location.state?.name || 'Student';
  
  const [learningMode, setLearningMode] = useState('video');
  const [isClassActive, setIsClassActive] = useState(false);
  const [code, setCode] = useState('// Write your practice code here\nconsole.log("Hello from Practice Mode!");');
  
  const teacherIdRef = useRef(null);
  const videoRef = useRef(null); // Teacher stream
  const localVideoRef = useRef(null); // Student webcam
  const localStreamRef = useRef(null); 
  const pcRef = useRef(null);

  // 1. Initialize Local Webcam
  useEffect(() => {
    navigator.mediaDevices.getUserMedia({ video: true, audio: false })
      .then((stream) => {
        localStreamRef.current = stream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
        // If class is already active and we know the teacher, ask for the stream now
        if (teacherIdRef.current && socket) {
          socket.emit('request_stream', { teacherId: teacherIdRef.current });
        }
      })
      .catch(err => {
        console.error("Camera access denied or unavailable", err);
        alert("Please enable your camera so Focus Monitoring works & teacher can see you.");
      });
      
      return () => {
        if (localStreamRef.current) {
          localStreamRef.current.getTracks().forEach(t => t.stop());
        }
      };
  }, [socket]);

  // 2. Socket & WebRTC Logic
  useEffect(() => {
    if (!socket) return;
    socket.emit('join_platform', { role: 'student', name, id: socket.id });
    socket.emit('join_class', { classId });

    socket.on('class_started', ({ teacherId }) => {
      setIsClassActive(true);
      teacherIdRef.current = teacherId;
      if (localStreamRef.current) {
        socket.emit('request_stream', { teacherId });
      }
    });

    socket.on('stream_started', () => {
      if (teacherIdRef.current && localStreamRef.current) {
        socket.emit('request_stream', { teacherId: teacherIdRef.current });
      } else {
        setIsClassActive(true);
      }
    });

    socket.on('teacher_disconnected', () => {
      setIsClassActive(false);
      teacherIdRef.current = null;
      if (pcRef.current) {
        pcRef.current.close();
        pcRef.current = null;
      }
      if (videoRef.current) videoRef.current.srcObject = null;
      alert('Teacher has disconnected the class.');
    });

    // Handle Teacher's Offer
    socket.on('offer', async ({ sender, sdp }) => {
      const pc = new RTCPeerConnection(rtcConfig);
      pcRef.current = pc;

      // Add our local stream tracks to the connection to send back to Teacher!
      if (localStreamRef.current) {
         localStreamRef.current.getTracks().forEach(track => {
             pc.addTrack(track, localStreamRef.current);
         });
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit('ice_candidate', { target: sender, candidate: event.candidate });
        }
      };

      pc.ontrack = (event) => {
        if (videoRef.current) {
           videoRef.current.srcObject = event.streams[0];
        }
      };

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('answer', { target: sender, sdp: pc.localDescription });
      } catch (e) {
        console.error('Error handling offer', e);
      }
    });

    socket.on('ice_candidate', async ({ sender, candidate }) => {
      if (pcRef.current && candidate) {
        try {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (e) {
           console.error('Error adding ICE candidate', e);
        }
      }
    });

    return () => {
      socket.off('class_started');
      socket.off('teacher_disconnected');
      socket.off('stream_started');
      socket.off('offer');
      socket.off('ice_candidate');
      if (pcRef.current) pcRef.current.close();
    };
  }, [socket, classId, name]);

  const leaveClass = () => {
    if (pcRef.current) pcRef.current.close();
    if (localStreamRef.current) {
         localStreamRef.current.getTracks().forEach(t => t.stop());
    }
    navigate('/');
  };

  const renderContentArea = () => {
    switch (learningMode) {
      case 'video':
      case 'audio':
        return (
          <div className="glass-panel" style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
            <div className="flex justify-between items-center mb-4">
              <h2>{learningMode === 'video' ? 'Live Video Class' : 'Live Audio Stream'}</h2>
              {!isClassActive && <span className="mode-badge" style={{ background: 'var(--warning)', color: '#fff' }}>Waiting for teacher...</span>}
            </div>
            
            <div className="video-container" style={{ flex: 1, display: learningMode === 'audio' ? 'none' : 'block' }}>
               <video ref={videoRef} autoPlay playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }}></video>
               {(!isClassActive || !videoRef.current?.srcObject) && (
                 <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#000', zIndex: 10 }}>
                   <span style={{ color: '#555' }}>Teacher Stream Offline</span>
                 </div>
               )}
            </div>
            
            {learningMode === 'audio' && (
              <div className="flex items-center justify-center w-full glass-panel" style={{ flex: 1, background: 'rgba(0,0,0,0.2)' }}>
                <div className="animate-pulse" style={{ fontSize: '3rem' }}>🎧</div>
                <p className="mt-4 text-muted">Low-bandwidth Audio Mode active</p>
              </div>
            )}
          </div>
        );
      case 'study':
        return (
           <div className="glass-panel" style={{ height: '100%' }}>
            <h2>Study Materials</h2>
            <p className="text-muted mt-4">No materials shared by teacher yet.</p>
          </div>
        );
      case 'practice':
        return (
          <div className="glass-panel" style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
            <h2>Code Playground</h2>
            <textarea 
              className="input-field mt-4" 
              style={{ flex: 1, fontFamily: 'monospace', resize: 'none', background: '#0f172a' }}
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div className="app-container">
      <FocusMonitor classId={classId} socket={socket} videoElementRef={localVideoRef} />
      
      <header className="nav-header">
        <div className="brand">FocusLearn</div>
        <div className="flex items-center gap-4">
           <div className="flex gap-2" style={{ background: 'rgba(255,255,255,0.05)', padding: '4px', borderRadius: '8px' }}>
              <button className={`btn ${learningMode === 'video' ? 'btn-primary' : ''}`} onClick={() => setLearningMode('video')}>🎥 Video</button>
              <button className={`btn ${learningMode === 'audio' ? 'btn-primary' : ''}`} onClick={() => setLearningMode('audio')}>🎧 Audio</button>
              <button className={`btn ${learningMode === 'study' ? 'btn-primary' : ''}`} onClick={() => setLearningMode('study')}>📚 Study</button>
              <button className={`btn ${learningMode === 'practice' ? 'btn-primary' : ''}`} onClick={() => setLearningMode('practice')}>💻 Practice</button>
           </div>
          <button className="btn btn-danger" onClick={leaveClass}>Leave</button>
        </div>
      </header>

      <main className="dashboard-grid">
        <div className="main-content" style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 120px)' }}>
          {renderContentArea()}
        </div>

        <div className="sidebar" style={{ height: 'calc(100vh - 120px)' }}>
          <div className="glass-panel" style={{ marginBottom: '24px', padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '12px', borderBottom: '1px solid var(--glass-border)' }}>
              <h3 style={{ fontSize: '0.9rem', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ width: '8px', height: '8px', background: 'var(--success)', borderRadius: '50%', display: 'inline-block' }}></span>
                Your Camera (Broadcasting to Teacher)
              </h3>
            </div>
            <video 
              ref={localVideoRef} 
              autoPlay 
              muted 
              playsInline 
              style={{ width: '100%', display: 'block', aspectRatio: '16/9', objectFit: 'cover', transform: 'scaleX(-1)' }} 
            ></video>
          </div>
          <AIChatbot />
        </div>
      </main>
    </div>
  );
};

export default StudentDashboard;
