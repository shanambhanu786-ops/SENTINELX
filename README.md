--SENTINELX AI
--An Autonomous Edge-Powered Intelligent Surveillance and Anomaly Detection System
Project concept: A privacy-focused, locally processed surveillance application that combines computer vision, object tracking, temporal analysis, and anomaly detection.
SENTINELX AI is designed to analyze live camera feeds and uploaded videos on a local device. Its goal is to detect supported objects, track their movement, identify potentially unusual activity, and present results through a real-time dashboard—without requiring cloud-based video processing.
--Table of Contents
||Key Features ||
--System Architecture
--Technology Stack
Project Structure
Prerequisites
Getting Started
Configuration
Running the Application
API Overview
AI Modules
Data and Privacy
Testing
Performance Evaluation
Current Implementation Status
Limitations
Future Enhancements
Contributing
Team
License
Key Features
Real-time object detection: Detect supported classes in webcam footage, CCTV streams, and uploaded videos using YOLOv6.
Visual feature extraction: Use CNN-based features to represent spatial information in video frames.
Object tracking: Associate detections across frames and maintain track IDs using a tracking algorithm.
Temporal analysis: Use an LSTM model to analyze sequences of frame-level features and movement patterns.
Anomaly detection: Explore a Variational Autoencoder (VAE) to identify patterns that differ from learned normal activity.
Live monitoring dashboard: View video, detections, alerts, and system metrics in one interface.
Local-first processing: Keep video inference and event processing on the host device. Internet access may still be needed to install dependencies or obtain model weights.
Event history and analytics: Store event metadata and review trends over time.
Performance monitoring: Measure FPS, inference latency, and resource utilization.
Important: Object detection is not the same as identifying a threat. An anomaly score is an indicator for review, not proof of wrongdoing. The system should not make consequential decisions about people without human review.
System Architecture
Camera / CCTV / Uploaded Video
              |
              v
       OpenCV Frame Capture
              |
              v
       YOLOv6 Object Detection
              |
              v
       Object Tracking (IDs)
              |
       +------+------+
       |             |
       v             v
 CNN Feature     Detection Metadata
 Extraction          |
       |             |
       v             |
 LSTM Temporal       |
 Analysis            |
       |             |
       v             |
 VAE Anomaly         |
 Detection           |
       +------+------+
              |
              v
     Event / Alert Manager
              |
       +------+------+
       |             |
       v             v
 PostgreSQL       Redis
 Event Records    Optional Cache
       |
       v
 FastAPI + WebSocket
       |
       v
 React Dashboard
The CNN, LSTM, and VAE components are separate stages. They must be trained, evaluated, and integrated with compatible inputs and outputs; installing their libraries alone does not provide trained models.
Technology Stack
Layer
Technologies
Frontend
React.js, JavaScript, HTML5, CSS3, Tailwind CSS
Backend
Python, FastAPI, REST APIs, WebSockets
Computer vision
OpenCV
Object detection
YOLOv6, PyTorch
Feature extraction
CNN
Temporal modeling
LSTM
Anomaly detection
Variational Autoencoder (VAE)
Data storage
PostgreSQL
Optional caching
Redis
Visualization
Recharts or a similar chart library
Project Structure
A suggested modular structure:
sentinelx-ai/
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── config.py
│   │   ├── api/
│   │   │   ├── routes_detection.py
│   │   │   ├── routes_events.py
│   │   │   └── routes_analytics.py
│   │   ├── services/
│   │   │   ├── video_capture.py
│   │   │   ├── detection.py
│   │   │   ├── tracking.py
│   │   │   ├── feature_extraction.py
│   │   │   ├── temporal_model.py
│   │   │   ├── anomaly_detection.py
│   │   │   └── event_manager.py
│   │   ├── database/
│   │   │   ├── database.py
│   │   │   └── models.py
│   │   └── websocket/
│   │       └── manager.py
│   ├── tests/
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── services/
│   │   └── App.jsx
│   └── package.json
├── models/
│   ├── yolo/
│   ├── lstm/
│   └── vae/
├── data/
│   ├── samples/
│   └── events/
├── docs/
├── .gitignore
└── README.md
This is a recommended layout. Update it to match the files actually present in your repository.
Prerequisites
Python 3.10 or a version supported by the selected PyTorch and YOLOv6 releases.
Node.js and npm.
Git.
A webcam or sample video for testing.
PostgreSQL if persistent database storage is enabled.
Redis if caching is enabled.
A compatible CPU or NVIDIA GPU. GPU acceleration is optional and depends on the installed PyTorch build and hardware.
Getting Started
1. Clone the repository
git clone <YOUR_REPOSITORY_URL
