import React, { useEffect, useRef } from 'react';

const FocusMonitor = ({ classId, socket, videoElementRef }) => {
  const focusScoreRef = useRef(100);
  const intervalRef = useRef(null);
  const detectorRef = useRef(null);
  const noFaceFramesRef = useRef(0);

  useEffect(() => {
    if (!socket || !classId) return;

    // Tab/blur heuristics
    const handleVisibilityChange = () => {
      if (document.hidden) {
        focusScoreRef.current = Math.max(0, focusScoreRef.current - 15);
        socket.emit('distraction_alert', { classId, alertType: 'Switched tabs' });
      } else {
        socket.emit('distraction_alert', { classId, alertType: 'Returned to tab' });
      }
      sendUpdate();
    };

    const handleWindowBlur = () => {
      focusScoreRef.current = Math.max(0, focusScoreRef.current - 10);
      socket.emit('distraction_alert', { classId, alertType: 'Lost application focus' });
      sendUpdate();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);

    const sendUpdate = () => {
      socket.emit('focus_update', { classId, focusData: { score: focusScoreRef.current } });
    };

    // Computer Vision Initialization
    let isRunning = true;
    const initializeVision = async () => {
      try {
        const vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/vision_bundle.js');
        const FilesetResolver = vision.FilesetResolver;
        const FaceDetector = vision.FaceDetector;

        const visionOptions = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/wasm"
        );

        detectorRef.current = await FaceDetector.createFromOptions(visionOptions, {
          baseOptions: {
            modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite",
            delegate: "GPU"
          },
          runningMode: "VIDEO"
        });

        console.log("MediaPipe FaceDetector initialized successfully.");
        if (isRunning) processVideo();

      } catch (e) {
        console.error("Error initializing MediaPipe FaceDetector:", e);
      }
    };

    const processVideo = async () => {
      if (!isRunning || !detectorRef.current) return;
      const video = videoElementRef?.current;
      
      if (video && video.readyState >= 2) { // HAVE_CURRENT_DATA
        try {
          const timestamp = performance.now();
          const results = detectorRef.current.detectForVideo(video, timestamp);
          
          if (results.detections.length === 0) {
            noFaceFramesRef.current += 1;
            // E.g. ~30 FPS -> 60 frames is ~2 seconds of no face
            if (noFaceFramesRef.current === 60) {
              focusScoreRef.current = Math.max(0, focusScoreRef.current - 20);
              socket.emit('distraction_alert', { classId, alertType: 'Looking away from screen / left seat' });
              sendUpdate();
            } else if (noFaceFramesRef.current > 60 && noFaceFramesRef.current % 30 === 0) {
              // decrease score slightly every second they remain away
              focusScoreRef.current = Math.max(0, focusScoreRef.current - 5);
              sendUpdate();
            }
          } else {
            // Face found!
            if (noFaceFramesRef.current >= 60) {
               socket.emit('distraction_alert', { classId, alertType: 'Returned to screen' });
            }
            noFaceFramesRef.current = 0;
            // Recover score
            if (focusScoreRef.current < 100) {
               focusScoreRef.current = Math.min(100, focusScoreRef.current + 1);
            }
          }
        } catch (err) {
          console.error("Face detection error during loop", err);
        }
      }

      // Keep looping
      requestAnimationFrame(processVideo);
    };

    initializeVision();

    // Standard interval backup
    intervalRef.current = setInterval(() => { sendUpdate(); }, 5000);

    return () => {
      isRunning = false;
      clearInterval(intervalRef.current);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [socket, classId, videoElementRef]);

  return null;
};

export default FocusMonitor;
