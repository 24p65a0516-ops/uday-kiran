import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';

const Home = () => {
  const [name, setName] = useState('');
  const [role, setRole] = useState('student');
  const [classId, setClassId] = useState('');
  const navigate = useNavigate();

  const handleJoin = (e) => {
    e.preventDefault();
    if (!name || (!classId && role === 'student')) return;
    
    // For teacher, they can create a class if classId is empty
    const finalClassId = classId || Math.random().toString(36).substring(2, 9);
    
    // Pass name in state to the next route
    if (role === 'teacher') {
      navigate(`/teacher/${finalClassId}`, { state: { name } });
    } else {
      navigate(`/student/${finalClassId}`, { state: { name } });
    }
  };

  return (
    <div className="app-container" style={{ alignItems: 'center', justifyContent: 'center' }}>
      <div className="glass-panel" style={{ width: '100%', maxWidth: '400px' }}>
        <div style={{ textAlign: 'center', marginBottom: '24px' }}>
          <h1 className="brand" style={{ fontSize: '2rem' }}>FocusLearn</h1>
          <p className="text-muted mt-4">AI-powered Distraction-Free Learning</p>
        </div>

        <form onSubmit={handleJoin} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <label className="text-sm text-muted" style={{ display: 'block', marginBottom: '8px' }}>Your Name</label>
            <input 
              className="input-field" 
              type="text" 
              placeholder="Enter your name" 
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="text-sm text-muted" style={{ display: 'block', marginBottom: '8px' }}>Join As</label>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button 
                type="button"
                className={`btn w-full ${role === 'student' ? 'btn-primary' : ''}`}
                onClick={() => setRole('student')}
              >
                Student
              </button>
              <button 
                type="button"
                className={`btn w-full ${role === 'teacher' ? 'btn-primary' : ''}`}
                onClick={() => setRole('teacher')}
              >
                Teacher
              </button>
            </div>
          </div>

          <div>
            <label className="text-sm text-muted" style={{ display: 'block', marginBottom: '8px' }}>
              {role === 'teacher' ? 'Class ID (Optional)' : 'Class ID'}
            </label>
            <input 
              className="input-field" 
              type="text" 
              placeholder={role === 'teacher' ? 'Leave empty to create new' : 'Enter Class ID'} 
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              required={role === 'student'}
            />
          </div>

          <button type="submit" className="btn btn-primary w-full mt-4" style={{ padding: '12px' }}>
            {role === 'teacher' ? 'Start Class' : 'Join Class'}
          </button>
        </form>
      </div>
    </div>
  );
};

export default Home;
