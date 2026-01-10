#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Face Recognition Attendance System - Main Application
"""

import os
import base64
import json
from datetime import datetime, timedelta
import pytz
from flask import Flask, render_template, Response, jsonify, request, redirect, url_for, session
from flask_socketio import SocketIO, emit
# from flask_mail import Mail, Message
import cv2
import torch
import joblib
import numpy as np
import pandas as pd
from pymongo import MongoClient
from bson.objectid import ObjectId
from gridfs import GridFS
from facenet_pytorch import InceptionResnetV1, MTCNN
from PIL import Image
import io
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

# Initialize Flask and extensions
app = Flask(__name__)
app.config['SECRET_KEY'] = os.getenv('SECRET_KEY', 'your-secret-key-here')

# Email configuration (optional)
app.config['MAIL_SERVER'] = 'smtp.gmail.com'
app.config['MAIL_PORT'] = 587
app.config['MAIL_USE_TLS'] = True
app.config['MAIL_USERNAME'] = os.getenv('EMAIL_USER')
app.config['MAIL_PASSWORD'] = os.getenv('EMAIL_PASS')

# mail = Mail(app)
socketio = SocketIO(app, cors_allowed_origins="*")

# MongoDB configuration - REACTIVATED FOR REAL PROJECT
MONGO_URI = os.getenv('MONGO_URI', 'mongodb+srv://harshavignesh15:Harsha%402005@cluster0.5j3qb.mongodb.net/?retryWrites=true&w=majority')
print(f"🔗 Connecting to MongoDB: {MONGO_URI[:50]}...")

try:
    client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=5000)
    # Test the connection
    client.admin.command('ping')
    db = client.face_attendance
    attendance_collection = db.attendance
    students_collection = db.students
    fs = GridFS(db)
    print("✅ Successfully connected to MongoDB!")
except Exception as e:
    print(f"⚠️ MongoDB connection failed: {str(e)[:100]}...")
    print("📝 Running in CSV-only mode (MongoDB features disabled)")
    client = None
    db = None
    attendance_collection = None
    students_collection = None
    fs = None

# Load AI models
device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
mtcnn = MTCNN(image_size=160, margin=20, keep_all=False, device=device)
facenet = InceptionResnetV1(pretrained='vggface2').eval().to(device)

# Timezone configuration (adjust this to your local timezone)
LOCAL_TIMEZONE = pytz.timezone('Asia/Kolkata')  # Change this to your timezone

# Load KNN and label encoder
knn = joblib.load('knn_model.pkl')
le = joblib.load('label_encoder.pkl')

# Current recognition state
current_recognition = {'name': None, 'confidence': 0, 'timestamp': None}

# Track marked names to avoid duplicates (session-based)
marked_today = set()

# Admin authentication configuration
ADMIN_USERNAME = os.getenv('ADMIN_USERNAME', 'admin')
ADMIN_PASSWORD = os.getenv('ADMIN_PASSWORD', 'admin123')

def get_local_time():
    """Get current local time with timezone"""
    utc_now = datetime.utcnow().replace(tzinfo=pytz.utc)
    local_now = utc_now.astimezone(LOCAL_TIMEZONE)
    return local_now

def send_email_notification(name, timestamp):
    """Send email notification when student attendance is marked"""
    try:
        # Email functionality is currently disabled (Message class not imported)
        print(f"📧 Email notification would be sent for {name}")
        return False
        
    except Exception as e:
        print(f"❌ Failed to send email notification: {e}")
        return False

def init_students_db():
    """Initialize students in database if using MongoDB"""
    if db is None:
        return
        
    # Check if students exist, if not add default ones
    if students_collection.count_documents({}) == 0:
        default_students = [
            {'name': 'dhivya', 'student_id': 'STU001', 'email': 'dhivya@example.com'},
            {'name': 'harsha', 'student_id': 'STU002', 'email': 'harsha@example.com'},
            {'name': 'lakxitha', 'student_id': 'STU003', 'email': 'lakxitha@example.com'},
            {'name': 'ragini', 'student_id': 'STU004', 'email': 'ragini@example.com'}
        ]
        students_collection.insert_many(default_students)
        print("✅ Default students added to database")

def save_attendance_to_db(name, image_data=None):
    """Save attendance to MongoDB or CSV fallback"""
    now = get_local_time()
    today_start = datetime.combine(now.date(), datetime.min.time())
    today_start = LOCAL_TIMEZONE.localize(today_start)
    
    if db is not None:
        # Check if already marked today with proper timezone handling
        today_end = today_start.replace(hour=23, minute=59, second=59, microsecond=999999)
        
        existing = attendance_collection.find_one({
            'name': name,
            'timestamp': {
                '$gte': today_start,
                '$lte': today_end
            }
        })
        
        # Also check with naive datetime for backward compatibility  
        if not existing:
            naive_start = datetime.combine(now.date(), datetime.min.time())
            naive_end = datetime.combine(now.date(), datetime.max.time())
            existing = attendance_collection.find_one({
                'name': name,
                'timestamp': {
                    '$gte': naive_start,
                    '$lte': naive_end
                }
            })
        
        if existing:
            existing_time = existing.get('timestamp')
            if hasattr(existing_time, 'strftime'):
                time_str = existing_time.strftime('%I:%M %p')
            else:
                time_str = str(existing_time)
            print(f"⚠️  {name} already marked present today at {time_str}")
            return False, f"Attendance already marked for {name} today at {time_str}"
        
        # Save image to GridFS if provided
        image_id = None
        if image_data and image_data.startswith('data:image'):
            try:
                # Remove data URL prefix
                header, data = image_data.split(',', 1)
                image_binary = base64.b64decode(data)
                image_id = fs.put(image_binary, filename=f"{name}_{now.isoformat()}.jpg")
            except Exception as e:
                print(f"Error saving image: {e}")
        
        # Insert attendance record
        record = {
            'name': name,
            'timestamp': now,
            'status': 'Present',
            'image_id': image_id,
            'created_at': now
        }
        
        result = attendance_collection.insert_one(record)
        
        # Send real-time notification via WebSocket
        socketio.emit('attendance_marked', {
            'name': name,
            'time': now.isoformat(),
            'message': f'{name} marked present at {now.strftime("%I:%M %p")}'
        })
        
        # Send email notification to admin
        send_email_notification(name, now)
        
        return True, "Attendance marked successfully"
    
    # Fallback to CSV when MongoDB is disabled
    print(f"🔄 Checking attendance for {name}...")
    
    ATTENDANCE_FILE = 'attendance.csv'
    
    # Create CSV file with proper headers if it doesn't exist
    if not os.path.exists(ATTENDANCE_FILE):
        df_empty = pd.DataFrame(columns=['Name', 'Roll_Number', 'Time'])
        df_empty.to_csv(ATTENDANCE_FILE, index=False)
    
    # Read existing CSV
    df = pd.read_csv(ATTENDANCE_FILE)
    
    # Check if student already marked today in CSV
    today_str = now.strftime("%Y-%m-%d")
    if not df.empty:
        df['Date'] = pd.to_datetime(df['Time']).dt.strftime("%Y-%m-%d")
        existing_today = df[(df['Name'].str.lower() == name.lower()) & (df['Date'] == today_str)]
        if not existing_today.empty:
            existing_time = existing_today.iloc[0]['Time']
            print(f"⚠️  {name} already marked present today in CSV at {existing_time}")
            return False, f"Attendance already marked for {name} today at {existing_time}"
    
    # Get roll number from students.csv if available
    roll_number = ""
    try:
        if os.path.exists('students.csv'):
            students_df = pd.read_csv('students.csv')
            student_match = students_df[students_df['Name'].str.lower() == name.lower()]
            if not student_match.empty:
                roll_number = str(student_match.iloc[0]['Roll_Number'])
    except Exception as e:
        print(f"Error getting roll number: {e}")
    
    # Add new attendance entry
    new_entry = pd.DataFrame([[name, roll_number, now.strftime("%Y-%m-%d %H:%M:%S")]], 
                            columns=['Name', 'Roll_Number', 'Time'])
    df = pd.concat([df, new_entry], ignore_index=True)
    df.to_csv(ATTENDANCE_FILE, index=False)
    
    marked_today.add(name)
    print(f"✅ Saved attendance to CSV: {name} at {now.strftime('%Y-%m-%d %H:%M:%S')}")
    
    # Send email notification to admin
    try:
        send_email_notification(name, now)
    except:
        pass  # Ignore email errors when not configured
    
    return True, "Attendance marked successfully"

# ... (Your existing imports, Flask setup, MongoDB/Email config, model loading, etc. stay the same) ...

# Load KNN and label encoder
knn = joblib.load('knn_model.pkl')
le = joblib.load('label_encoder.pkl')

# Current recognition state
current_recognition = {'name': None, 'confidence': 0, 'timestamp': None}

# Track marked names to avoid duplicates (session-based)
marked_today = set()

# Admin authentication configuration
ADMIN_USERNAME = os.getenv('ADMIN_USERNAME', 'admin')
ADMIN_PASSWORD = os.getenv('ADMIN_PASSWORD', 'admin123')

# Webcam capture and face recognition
def generate_frames():
    cap = cv2.VideoCapture(0, cv2.CAP_DSHOW)  # Use DirectShow on Windows for better compatibility
    
    # Check if camera opened successfully
    if not cap.isOpened():
        print("❌ ERROR: Could not open camera!")
        # Try alternative camera indices
        for i in range(1, 3):
            cap = cv2.VideoCapture(i, cv2.CAP_DSHOW)
            if cap.isOpened():
                print(f"✅ Camera found at index {i}")
                break
    
    if not cap.isOpened():
        print("❌ FATAL: No camera found on any index!")
        return
    
    # Set camera properties for better performance
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
    cap.set(cv2.CAP_PROP_FPS, 30)
    
    global current_recognition 

    recognition_threshold = 0.6 
    frame_skip = 5 
    frame_count = 0 

    # --- Configuration for Focused Vision ---
    min_face_size_pixels = 80 # Minimum width/height of a face bounding box to be considered.
    roi_x_start_ratio, roi_y_start_ratio = 0.25, 0.15 
    roi_x_end_ratio, roi_y_end_ratio = 0.75, 0.85   

    # Variables to hold the LAST successful AI recognition/detection result for drawing
    last_drawn_text = "Looking for face..." 
    last_drawn_color = (255, 255, 255) # White, default
    last_drawn_box = None # Stores the single box to draw (if any)

    ai_process_width = 480 

    while True:
        success, frame = cap.read()
        if not success:
            print("Failed to grab frame from webcam.")
            break

        frame = cv2.flip(frame, 1) # Mirror the frame horizontally

        frame_h, frame_w, _ = frame.shape 

        # Calculate ROI pixel coordinates (for drawing and filtering)
        roi_x_start = int(frame_w * roi_x_start_ratio)
        roi_y_start = int(frame_h * roi_y_start_ratio)
        roi_x_end = int(frame_w * roi_x_end_ratio)
        roi_y_end = int(frame_h * roi_y_end_ratio)

        # Draw ROI rectangle on frame for visualization (Optional, remove in production)
        cv2.rectangle(frame, (roi_x_start, roi_y_start), (roi_x_end, roi_y_end), (255, 0, 0), 2)
        cv2.putText(frame, "Recognition Zone", (roi_x_start + 5, roi_y_start + 20), 
                    cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 0, 0), 1)


        frame_count += 1
        should_process_ai = (frame_count % frame_skip == 0)

        # Initialize global recognition state for this cycle (for external API calls)
        global_recognition_name = None 
        global_recognition_confidence = 0
        global_recognition_timestamp = get_local_time().isoformat()

        # Only run AI models on specific frames
        if should_process_ai:
            # --- NEW: Create a downscaled frame for AI processing ---
            # Calculate new height to maintain aspect ratio
            ai_process_height = int(frame_h * (ai_process_width / frame_w))
            frame_for_ai = cv2.resize(frame, (ai_process_width, ai_process_height))

            img_rgb_for_ai = cv2.cvtColor(frame_for_ai, cv2.COLOR_BGR2RGB)
            img_pil_for_ai = Image.fromarray(img_rgb_for_ai)

            # Detect faces in the downscaled image
            all_detected_boxes_ai_res, _ = mtcnn.detect(img_pil_for_ai) 
            
            # Scale detected box coordinates back to original resolution
            all_detected_boxes_orig_res = []
            if all_detected_boxes_ai_res is not None:
                x_scale = frame_w / ai_process_width
                y_scale = frame_h / ai_process_height
                for box in all_detected_boxes_ai_res:
                    x1, y1, x2, y2 = box
                    all_detected_boxes_orig_res.append([x1 * x_scale, y1 * y_scale, x2 * x_scale, y2 * y_scale])

            # --- Reset display variables for this AI processing cycle ---
            current_recognition_display_text_for_AI = "Looking for face..."
            current_recognition_display_color_for_AI = (255, 255, 255)
            box_for_drawing_this_frame = None 

            # Filter faces based on size and ROI (using original resolution coords)
            relevant_faces_in_roi = [] 
            other_relevant_faces = []  

            if all_detected_boxes_orig_res is not None:
                for box in all_detected_boxes_orig_res:
                    x1, y1, x2, y2 = box
                    face_width = x2 - x1
                    face_height = y2 - y1

                    if face_width >= min_face_size_pixels and face_height >= min_face_size_pixels:
                        face_center_x = (x1 + x2) / 2
                        face_center_y = (y1 + y2) / 2

                        if (roi_x_start <= face_center_x <= roi_x_end and
                            roi_y_start <= face_center_y <= roi_y_end):
                            relevant_faces_in_roi.append(box)
                        else:
                            other_relevant_faces.append(box) 
            
            # --- Decision Logic Based on Filtered Faces ---

            if len(relevant_faces_in_roi) == 1 and len(other_relevant_faces) == 0:
                # Scenario 1: Exactly ONE relevant face, and it's in the ROI
                box = relevant_faces_in_roi[0] 
                x_min, y_min, x_max, y_max = [int(b) for b in box]
                x_min, y_min = max(0, x_min), max(0, y_min)
                x_max, y_max = min(frame.shape[1], x_max), min(frame.shape[0], y_max)

                face_img_cropped_bgr = frame[y_min:y_max, x_min:x_max] # Crop from original frame
                face_pil_cropped = Image.fromarray(cv2.cvtColor(face_img_cropped_bgr, cv2.COLOR_BGR2RGB))
                
                face_tensor = mtcnn(face_pil_cropped) 

                if face_tensor is not None:
                    face_tensor = face_tensor.unsqueeze(0).to(device)
                    embedding = facenet(face_tensor).detach().cpu().numpy()

                    distances, indices = knn.kneighbors(embedding)
                    min_distance = distances[0][0] 

                    if min_distance < recognition_threshold:
                        predicted_label_encoded = knn.predict(embedding)[0]
                        display_name = le.inverse_transform([predicted_label_encoded])[0]
                        
                        accuracy = max(0.0, 1.0 - (min_distance / recognition_threshold))
                        
                        current_recognition_display_text_for_AI = f"{display_name}" 
                        current_recognition_display_color_for_AI = (0, 255, 0) # Green
                        
                        global_recognition_name = display_name 
                        global_recognition_confidence = float(accuracy)
                        global_recognition_timestamp = get_local_time().isoformat()
                        box_for_drawing_this_frame = box 
                    else:
                        current_recognition_display_text_for_AI = f"Unknown" 
                        current_recognition_display_color_for_AI = (0, 0, 255) # Red
                        box_for_drawing_this_frame = box 
                else:
                    current_recognition_display_text_for_AI = "Keep face straight!"
                    current_recognition_display_color_for_AI = (0, 255, 255) # Yellow
                    box_for_drawing_this_frame = box 
            
            elif len(relevant_faces_in_roi) > 1 or len(other_relevant_faces) > 0:
                # Scenario 2: Multiple relevant faces (either in ROI or outside)
                current_recognition_display_text_for_AI = "Only one person at a time, please!"
                current_recognition_display_color_for_AI = (0, 165, 255) # Orange for warning
                
                # Pick one box to draw the warning text on (from relevant_faces_in_roi, then other_relevant_faces)
                if len(relevant_faces_in_roi) > 0: 
                    box_for_drawing_this_frame = relevant_faces_in_roi[0] 
                elif len(other_relevant_faces) > 0: 
                    box_for_drawing_this_frame = other_relevant_faces[0]
                else: 
                    box_for_drawing_this_frame = None 

            # Update global 'current_recognition' and persistent display variables
            current_recognition = {
                'name': global_recognition_name,
                'confidence': global_recognition_confidence,
                'timestamp': global_recognition_timestamp
            }
            # Update the persistent drawing variables
            last_drawn_text = current_recognition_display_text_for_AI
            last_drawn_color = current_recognition_display_color_for_AI
            last_drawn_box = box_for_drawing_this_frame 
        
        # --- Drawing Phase (always draws, using the latest known results) ---
        if last_drawn_box is not None:
            # Draw the single box for the primary recognition status
            x_min, y_min, x_max, y_max = [int(b) for b in last_drawn_box]
            x_min, y_min = int(x_min), int(y_min) # Ensure integer coordinates for drawing
            x_max, y_max = int(x_max), int(y_max)
            
            cv2.rectangle(frame, (x_min, y_min), (x_max, y_max), last_drawn_color, 2)
            cv2.putText(frame, last_drawn_text, (x_min, y_min - 10), cv2.FONT_HERSHEY_SIMPLEX, 0.9, last_drawn_color, 2)
        else:
            # If no primary face was found (looking for face, or primary was too small/off-ROI)
            cv2.putText(frame, last_drawn_text, (30, 60), cv2.FONT_HERSHEY_SIMPLEX, 1.0, last_drawn_color, 2)

        ret, buffer = cv2.imencode('.jpg', frame)
        frame_bytes = buffer.tobytes()

        yield (b'--frame\r\n'
               b'Content-Type: image/jpeg\r\n\r\n' + frame_bytes + b'\r\n')
    
    # Cleanup when generator exits
    cap.release()
    print("📹 Camera released")

# Routes
# Debug endpoint to check attendance data
@app.route('/debug_attendance')
def debug_attendance():
    try:
        now = get_local_time()
        today = now.date()
        
        debug_info = {
            'current_time': now.isoformat(),
            'today': str(today),
            'timezone': str(LOCAL_TIMEZONE)
        }
        
        if db is not None and attendance_collection is not None:
            # Get all attendance records
            all_records = list(attendance_collection.find({}, {'name': 1, 'timestamp': 1}).sort('timestamp', -1).limit(10))
            debug_info['total_records'] = attendance_collection.count_documents({})
            debug_info['latest_records'] = []
            
            for record in all_records:
                record_info = {
                    'name': record.get('name'),
                    'timestamp': str(record.get('timestamp')),
                    'timestamp_type': type(record.get('timestamp')).__name__
                }
                debug_info['latest_records'].append(record_info)
        
        return jsonify(debug_info)
    except Exception as e:
        return jsonify({'error': str(e)})

@app.route('/', methods=['GET', 'POST'])
def index():
    if request.method == 'POST':
        full_name = request.form.get('fullName')
        roll_number = request.form.get('rollNumber') 
        user_type = request.form.get('userType')
        
        if user_type == 'student':
            # For students, set session and redirect to student portal
            session['student'] = full_name
            if roll_number:
                session['student_roll'] = roll_number
            return redirect(url_for('student'))
        elif user_type == 'admin':
            # For admin, redirect to login page for authentication  
            return redirect(url_for('login'))
        
    return render_template('index.html')

@app.route('/student')
def student():
    # Check if student is logged in
    if not session.get('student'):
        return redirect(url_for('login'))
    return render_template('student.html')

@app.route('/webcam')
def webcam():
    """Direct access to webcam feed - for students after login"""
    if not session.get('student'):
        return redirect(url_for('login'))
    return render_template('webcam.html')

@app.route('/login', methods=['GET', 'POST'])
def login():
    if request.method == 'POST':
        username = request.form['username']
        password = request.form['password']
        user_type = request.form.get('user_type', 'student')  # Default to student
        
        if user_type == 'admin' and username == ADMIN_USERNAME and password == ADMIN_PASSWORD:
            session['admin'] = True
            return redirect(url_for('admin'))
        elif user_type == 'student':
            # For students, we can either validate against database or allow any student login
            # Let's check if student exists in database
            try:
                students_collection = db['students']
                student = students_collection.find_one({'name': username.lower()})
                if student:  # Student found in database
                    session['student'] = username
                    session['student_id'] = str(student['_id'])
                    return redirect(url_for('student'))  # Redirect to student portal with camera
                else:
                    return render_template('login.html', error="❌ Student not found in database")
            except Exception as e:
                print(f"Database error: {e}")
                # Fallback: allow any student login for demo purposes
                session['student'] = username
                return redirect(url_for('student'))
        else:
            return render_template('login.html', error="❌ Invalid credentials")
    return render_template('login.html')

@app.route('/logout')
def logout():
    session.pop('admin', None)
    session.pop('student', None)
    session.pop('student_id', None)
    return redirect(url_for('login'))

@app.route('/admin')
def admin():
    if not session.get('admin'):
        return redirect(url_for('login'))
    return render_template('admin.html')

@app.route('/video_feed')
def video_feed():
    return Response(generate_frames(), mimetype='multipart/x-mixed-replace; boundary=frame')

@app.route('/mark_attendance', methods=['POST'])
def mark_attendance():
    try:
        data = request.get_json()
        name = data.get('name')
        image_data = data.get('image')
        
        if not name:
            return jsonify({'success': False, 'message': 'Name is required'})
        
        success, message = save_attendance_to_db(name, image_data)
        
        if success:
            # Send email notification in background
            try:
                send_email_notification(name)
            except:
                pass  # Don't fail if email fails
        
        return jsonify({'success': success, 'message': message})
        
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)})

@app.route('/api/current_recognition')
def get_current_recognition():
    return jsonify(current_recognition)

@app.route('/api/recent_attendance')
def get_recent_attendance():
    try:
        now = get_local_time()
        today = now.date()
        today_start = datetime.combine(today, datetime.min.time())
        today_end = datetime.combine(today, datetime.max.time())
        today_start = LOCAL_TIMEZONE.localize(today_start)
        today_end = LOCAL_TIMEZONE.localize(today_end)
        
        print(f"🔍 Getting attendance records for {today}")
        print(f"🔍 Debug: Today is {today}, looking for records from {today_start} to {today_end}")
        
        if db is not None and attendance_collection is not None:
            # Get today's attendance from MongoDB
            try:
                records = list(attendance_collection.find(
                    {
                        'timestamp': {
                            '$gte': today_start,
                            '$lte': today_end
                        }
                    },
                    {'name': 1, 'timestamp': 1, 'roll_number': 1}
                ).sort('timestamp', -1))
                
                # If no records with timezone-aware query, try naive datetime (backward compatibility)
                if not records:
                    naive_start = datetime.combine(today, datetime.min.time())
                    naive_end = datetime.combine(today, datetime.max.time())
                    records = list(attendance_collection.find(
                        {
                            'timestamp': {
                                '$gte': naive_start,
                                '$lte': naive_end
                            }
                        },
                        {'name': 1, 'timestamp': 1, 'roll_number': 1}
                    ).sort('timestamp', -1))
                    print(f"🔍 Fallback query found {len(records)} records")
                
                print(f"🔍 MongoDB found {len(records)} records for today")
                
                # If MongoDB has records, use them
                if records:
                    # Convert ObjectId to string and format
                    for record in records:
                        record['_id'] = str(record['_id'])
                        # Format timestamp for display
                        if isinstance(record['timestamp'], datetime):
                            timestamp = record['timestamp']
                            print(f"🔍 Debug timestamp: {timestamp} (tzinfo: {timestamp.tzinfo})")
                            
                            # Handle timezone conversion properly
                            if timestamp.tzinfo is None:
                                # Naive datetime - treat as local time
                                local_time = timestamp
                                print(f"🔍 Treating naive datetime as local: {local_time}")
                            elif timestamp.tzinfo == pytz.utc:
                                # Stored as UTC, convert to local
                                local_time = timestamp.astimezone(LOCAL_TIMEZONE)
                                print(f"🔍 Converted UTC to local: {local_time}")
                            else:
                                # Already has timezone info, convert to local if needed
                                local_time = timestamp.astimezone(LOCAL_TIMEZONE)
                                print(f"🔍 Converted timezone to local: {local_time}")
                            
                            formatted_time = local_time.strftime('%I:%M %p')
                            print(f"🔍 Final formatted time: {formatted_time}")
                            
                            record['check_in_time'] = formatted_time
                            record['formatted_time'] = formatted_time
                        record['status'] = 'Present'
                        
                    print(f"✅ Returning {len(records)} MongoDB records")
                    return jsonify(records)
            except Exception as mongo_error:
                print(f"❌ MongoDB query failed: {mongo_error}")
        
        # Fallback to CSV (either if db is None or MongoDB query failed)
        print("🔍 Falling back to CSV...")
        if os.path.exists('attendance.csv'):
            try:
                df = pd.read_csv('attendance.csv')
                print(f"🔍 CSV has {len(df)} total records")
                
                if not df.empty:
                    # Filter today's records
                    today_str = today.strftime('%Y-%m-%d')
                    today_records = df[df['Time'].str.startswith(today_str)]
                    print(f"🔍 Found {len(today_records)} records for {today_str}")
                    
                    records = []
                    for _, row in today_records.iterrows():
                        # Parse time to format nicely
                        try:
                            time_obj = datetime.strptime(row['Time'], '%Y-%m-%d %H:%M:%S')
                            formatted_time = time_obj.strftime('%I:%M %p')
                        except:
                            formatted_time = row['Time']
                        
                        # Handle NaN values properly for all fields
                        name = row.get('Name', '')
                        if pd.isna(name):
                            name = 'Unknown'
                        
                        roll_num = row.get('Roll_Number', '')
                        if pd.isna(roll_num):
                            roll_num = ''
                        
                        timestamp = row.get('Time', '')
                        if pd.isna(timestamp):
                            timestamp = ''
                        
                        records.append({
                            'name': str(name),
                            'timestamp': str(timestamp),
                            'check_in_time': formatted_time,
                            'roll_number': str(roll_num),
                            'status': 'Present'
                        })
                    
                    print(f"✅ Returning {len(records)} CSV records")
                    print(f"📦 JSON Response: {records}")
                    return jsonify(records)
            except Exception as csv_error:
                print(f"❌ CSV read error: {csv_error}")
        
        print("❌ No records found anywhere")
        return jsonify([])
            
    except Exception as e:
        print(f"❌ Error in recent_attendance API: {e}")
        return jsonify([])

@app.route('/api/attendance_status/<student_name>')
def get_attendance_status(student_name):
    """Check if student has marked attendance today and return the timestamp"""
    try:
        now = get_local_time()
        today = now.date()
        today_start = datetime.combine(today, datetime.min.time())
        today_end = datetime.combine(today, datetime.max.time())
        today_start = LOCAL_TIMEZONE.localize(today_start)
        today_end = LOCAL_TIMEZONE.localize(today_end)
        
        print(f"🔍 Checking attendance status for: {student_name}")
        
        # Check MongoDB first
        if db is not None and attendance_collection is not None:
            try:
                record = attendance_collection.find_one({
                    'name': student_name,
                    'timestamp': {
                        '$gte': today_start,
                        '$lte': today_end
                    }
                }, sort=[('timestamp', -1)])
                
                if not record:
                    # Try naive datetime for backward compatibility
                    naive_start = datetime.combine(today, datetime.min.time())
                    naive_end = datetime.combine(today, datetime.max.time())
                    record = attendance_collection.find_one({
                        'name': student_name,
                        'timestamp': {
                            '$gte': naive_start,
                            '$lte': naive_end
                        }
                    }, sort=[('timestamp', -1)])
                
                if record:
                    timestamp = record.get('timestamp')
                    if isinstance(timestamp, datetime):
                        # Convert to local timezone if needed
                        if timestamp.tzinfo is None:
                            local_time = timestamp
                        else:
                            local_time = timestamp.astimezone(LOCAL_TIMEZONE)
                        
                        return jsonify({
                            'marked': True,
                            'timestamp': local_time.isoformat(),
                            'name': student_name
                        })
            except Exception as mongo_error:
                print(f"❌ MongoDB query error: {mongo_error}")
        
        # Fallback to CSV
        print("🔍 Checking CSV for attendance status...")
        if os.path.exists('attendance.csv'):
            df = pd.read_csv('attendance.csv')
            if not df.empty:
                today_str = today.strftime('%Y-%m-%d')
                # Filter for student and today
                student_records = df[
                    (df['Name'].str.lower() == student_name.lower()) & 
                    (df['Time'].str.startswith(today_str))
                ]
                
                if not student_records.empty:
                    # Get the latest record
                    latest_record = student_records.iloc[-1]
                    timestamp_str = latest_record['Time']
                    
                    return jsonify({
                        'marked': True,
                        'timestamp': timestamp_str,
                        'name': student_name
                    })
        
        # Not marked
        return jsonify({
            'marked': False,
            'name': student_name
        })
        
    except Exception as e:
        print(f"❌ Error checking attendance status: {e}")
        return jsonify({'marked': False, 'error': str(e)}), 500

@app.route('/api/stats')
def get_stats():
    try:
        now = get_local_time()
        today = now.date()
        today_start = datetime.combine(today, datetime.min.time())
        today_end = datetime.combine(today, datetime.max.time())
        today_start = LOCAL_TIMEZONE.localize(today_start)
        today_end = LOCAL_TIMEZONE.localize(today_end)
        
        present_today = 0
        total_students = 10  # Updated from 4 to 10
        
        print(f"🔍 Debug: Today is {today}, looking for records from {today_start} to {today_end}")
        
        if db is not None and attendance_collection is not None:
            # Try MongoDB first
            try:
                # Count UNIQUE students present today (not total records)
                unique_students = attendance_collection.distinct('name', {
                    'timestamp': {
                        '$gte': today_start,
                        '$lte': today_end
                    }
                })
                mongo_present = len(unique_students)
                
                # If no results, try with naive datetimes (for backward compatibility)
                if mongo_present == 0:
                    naive_start = datetime.combine(today, datetime.min.time())
                    naive_end = datetime.combine(today, datetime.max.time())
                    unique_students_naive = attendance_collection.distinct('name', {
                        'timestamp': {
                            '$gte': naive_start,
                            '$lte': naive_end
                        }
                    })
                    mongo_present = len(unique_students_naive)
                    print(f"🔍 Fallback query with naive datetime: {mongo_present} unique students found")
                    unique_students = unique_students_naive
                
                print(f"🔍 MongoDB query result: {mongo_present} unique students found for today")
                print(f"🔍 Unique students present: {unique_students}")
                
                # Count total students from images directory
                images_dir = 'images'
                if os.path.exists(images_dir):
                    total_students = len([d for d in os.listdir(images_dir) 
                                       if os.path.isdir(os.path.join(images_dir, d))])
                    print(f"🔍 Found {total_students} student folders in images directory")
                
                # Also try to get from students collection
                mongo_total = students_collection.count_documents({})
                if mongo_total > 0:
                    total_students = max(total_students, mongo_total)
                
                present_today = mongo_present
                print(f"✅ Using MongoDB data: {present_today}/{total_students}")
                
            except Exception as mongo_error:
                print(f"❌ MongoDB query failed: {mongo_error}")
                # Fall back to CSV
                present_today = 0
                if os.path.exists('attendance.csv'):
                    try:
                        df = pd.read_csv('attendance.csv')
                        if not df.empty:
                            # Count UNIQUE students present today from CSV  
                            today_str = today.strftime('%Y-%m-%d')
                            today_records = df[df['Time'].str.startswith(today_str)]
                            unique_students_csv = today_records['Name'].nunique()
                            present_today = unique_students_csv
                            print(f"✅ Using CSV fallback: {present_today} unique students for {today_str}")
                    except Exception as csv_error:
                        print(f"❌ CSV fallback failed: {csv_error}")
        else:
            # CSV fallback when no MongoDB connection
            ##print("🔍 No MongoDB connection, using CSV...")
            if os.path.exists('attendance.csv'):
                try:
                    df = pd.read_csv('attendance.csv')
                    if not df.empty:
                        today_str = today.strftime('%Y-%m-%d')
                        today_records = df[df['Time'].str.startswith(today_str)]
                        unique_students_csv = today_records['Name'].nunique()
                        present_today = unique_students_csv
                        print(f"✅ CSV only mode: {present_today} unique students for {today_str}")
                except Exception as e:
                    print(f"❌ CSV read error: {e}")
            
            # Count total students from images directory
            images_dir = 'images'
            if os.path.exists(images_dir):
                total_students = len([d for d in os.listdir(images_dir) 
                                   if os.path.isdir(os.path.join(images_dir, d))])
        
        result = {
            'present_today': present_today,
            'total_students': total_students,
            'attendance_rate': round((present_today / total_students) * 100) if total_students > 0 else 0
        }
        print(f"📊 Final result: {result}")
        
        return jsonify(result)
        
    except Exception as e:
        print(f"❌ Error in stats API: {e}")
        # Count students from images directory as fallback
        total_students = 10
        try:
            images_dir = 'images'
            if os.path.exists(images_dir):
                total_students = len([d for d in os.listdir(images_dir) 
                                   if os.path.isdir(os.path.join(images_dir, d))])
        except:
            pass
        return jsonify({'present_today': 0, 'total_students': total_students, 'attendance_rate': 0})

@app.route('/admin/attendance_logs')
def get_attendance_logs():
    if not session.get('admin'):
        return redirect(url_for('login'))
    try:
        date_filter = request.args.get('date')
        
        if db:
            query = {}
            if date_filter:
                filter_date = datetime.strptime(date_filter, '%Y-%m-%d')
                start_date = datetime.combine(filter_date.date(), datetime.min.time())
                end_date = start_date + timedelta(days=1)
                query['timestamp'] = {'$gte': start_date, '$lt': end_date}
            
            records = list(attendance_collection.find(query).sort('timestamp', -1))
            
            # Convert ObjectId to string and add image URLs
            for record in records:
                record['_id'] = str(record['_id'])
                if record.get('image_id'):
                    record['image_url'] = f"/api/image/{record['image_id']}"
            
            # Calculate stats
            today_start = datetime.combine(datetime.now().date(), datetime.min.time())
            present_today = attendance_collection.count_documents({
                'timestamp': {'$gte': today_start}
            })
            total_students = students_collection.count_documents({})
            
            last_record = attendance_collection.find_one({}, sort=[('timestamp', -1)])
            last_checkin = last_record['timestamp'].isoformat() if last_record else None
            
            return jsonify({
                'records': records,
                'stats': {
                    'present_today': present_today,
                    'total_students': total_students,
                    'last_checkin': last_checkin
                }
            })
        else:
            # CSV fallback
            records = []
            if os.path.exists('attendance.csv'):
                df = pd.read_csv('attendance.csv')
                for _, row in df.iterrows():
                    records.append({
                        '_id': str(len(records)),
                        'name': row['Name'],
                        'timestamp': row['Time'],
                        'status': 'Present'
                    })
            
            return jsonify({
                'records': records,
                'stats': {
                    'present_today': len(marked_today),
                    'total_students': 4,
                    'last_checkin': records[-1]['timestamp'] if records else None
                }
            })
            
    except Exception as e:
        return jsonify({'records': [], 'stats': {'present_today': 0, 'total_students': 4, 'last_checkin': None}})

@app.route('/admin/export_csv')
def export_csv():
    if not session.get('admin'):
        return redirect(url_for('login'))
    try:
        date_filter = request.args.get('date')
        
        if db:
            query = {}
            if date_filter:
                filter_date = datetime.strptime(date_filter, '%Y-%m-%d')
                start_date = datetime.combine(filter_date.date(), datetime.min.time())
                end_date = start_date + timedelta(days=1)
                query['timestamp'] = {'$gte': start_date, '$lt': end_date}
            
            records = list(attendance_collection.find(query).sort('timestamp', -1))
            
            # Create DataFrame
            data = []
            for record in records:
                data.append({
                    'Name': record['name'],
                    'Timestamp': record['timestamp'].strftime('%Y-%m-%d %H:%M:%S'),
                    'Status': record.get('status', 'Present')
                })
            
            df = pd.DataFrame(data)
        else:
            # CSV fallback
            if os.path.exists('attendance.csv'):
                df = pd.read_csv('attendance.csv')
            else:
                df = pd.DataFrame(columns=['Name', 'Time'])
        
        # Return CSV response
        csv_data = df.to_csv(index=False)
        response = Response(csv_data, mimetype='text/csv')
        filename = f"attendance_{date_filter or 'all'}.csv"
        response.headers['Content-Disposition'] = f'attachment; filename={filename}'
        
        return response
        
    except Exception as e:
        return jsonify({'error': str(e)})

@app.route('/api/image/<image_id>')
def get_image(image_id):
    """Serve images from GridFS"""
    if not fs:
        return "Image not found", 404
        
    try:
        file = fs.get(ObjectId(image_id))
        return Response(file.read(), mimetype='image/jpeg')
    except Exception as e:
        return "Image not found", 404

# WebSocket events
@socketio.on('connect')
def handle_connect():
    print('Client connected')
    emit('status', {'message': 'Connected to attendance system'})

@socketio.on('disconnect')
def handle_disconnect():
    print('Client disconnected')

# Initialize database
init_students_db()

# Test route for simulating attendance (remove in production)
@app.route('/test_attendance/<name>')
def test_attendance(name):
    """Test route to simulate attendance marking"""
    if not session.get('admin'):
        return redirect(url_for('login'))
    
    now = datetime.now()
    socketio.emit('attendance_marked', {
        'name': name,
        'time': now.isoformat(),
        'message': f'{name} marked present at {now.strftime("%I:%M %p")} (TEST)'
    })
    
    # Send test email notification
    email_sent = send_email_notification(name, now)
    
    return jsonify({
        'status': 'success',
        'message': f'Test attendance notification sent for {name}',
        'email_sent': email_sent
    })

# Test route for email functionality (no authentication needed)
@app.route('/test_email/<name>')
def test_email(name):
    """Test route to check email functionality"""
    now = datetime.now()
    
    # Send test email notification
    try:
        email_sent = send_email_notification(name, now)
        
        return jsonify({
            'status': 'success' if email_sent else 'error',
            'message': f'Test email {"sent successfully" if email_sent else "failed to send"} for {name}',
            'email_sent': email_sent,
            'timestamp': now.isoformat()
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': f'Email test failed: {str(e)}',
            'email_sent': False,
            'timestamp': now.isoformat()
        })

if __name__ == '__main__':
    print("🚀 Starting Smart Face Recognition Attendance System...")
    print("📹 Camera feed: http://127.0.0.1:5000")
    print("👨‍💼 Admin panel: http://127.0.0.1:5000/admin")
    print("🧪 Test attendance: http://127.0.0.1:5000/test_attendance/<name>")
    socketio.run(app, debug=True, host='127.0.0.1', port=5000)
