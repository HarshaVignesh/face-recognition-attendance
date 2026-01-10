document.addEventListener('DOMContentLoaded', function () {
  const loginForm = document.getElementById('loginForm');

  if (loginForm) {
    loginForm.addEventListener('submit', handleLogin);
  }
});

function handleLogin(e) {
  e.preventDefault();

  const userName = document.getElementById('userName').value.trim();
  const rollNo = document.getElementById('rollNo').value.trim();
  const userType = document.getElementById('userType').value;

  if (!userName) {
    showNotification('Please enter your full name.', 'error');
    return;
  }

  if (!userType) {
    showNotification('Please select user type.', 'error');
    return;
  }

  if (userType === 'student' && !rollNo) {
    showNotification('Roll Number is required for students.', 'error');
    return;
  }

  // Store user data in localStorage
  const userData = {
    name: userName,
    rollNo: userType === 'student' ? rollNo : '',
    userType: userType,
    timestamp: new Date().toISOString(),
  };

  localStorage.setItem('currentUser', JSON.stringify(userData));

  // Loading state on button
  const submitBtn = document.querySelector('.submit-btn');
  const originalText = submitBtn.innerHTML;
  submitBtn.innerHTML = '<i data-lucide="loader-2" class="animate-spin"></i> <span>Loading...</span>';
  submitBtn.disabled = true;

  // Redirect after delay
  setTimeout(() => {
    if (userType === 'admin') {
      window.location.href = '/login'; // redirect to admin login
    } else {
      window.location.href = '/student'; // redirect to backend student route
    }
  }, 1500);
}

function showNotification(message, type = 'info') {
  const notification = document.createElement('div');
  notification.className = `notification ${type}`;
  notification.innerHTML = `
      <div class="notification-content">
          <i data-lucide="${type === 'error' ? 'alert-circle' : 'info'}"></i>
          <span>${message}</span>
      </div>
  `;

  const style = document.createElement('style');
  style.textContent = `
      .notification {
          position: fixed;
          top: 20px;
          right: 20px;
          background: rgba(255, 255, 255, 0.95);
          backdrop-filter: blur(10px);
          border-radius: 10px;
          padding: 1rem;
          box-shadow: 0 10px 25px rgba(0, 0, 0, 0.1);
          z-index: 1000;
          animation: slideInRight 0.3s ease-out;
      }
      .notification.error {
          background: rgba(245, 101, 101, 0.95);
          color: white;
      }
      .notification-content {
          display: flex;
          align-items: center;
          gap: 0.5rem;
      }
      @keyframes slideInRight {
          from { transform: translateX(100%); opacity: 0; }
          to { transform: translateX(0); opacity: 1; }
      }
      .animate-spin {
          animation: spin 1s linear infinite;
      }
      @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
      }
  `;

  document.head.appendChild(style);
  document.body.appendChild(notification);

  if (typeof lucide !== 'undefined') {
    lucide.createIcons();
  }

  setTimeout(() => {
    notification.style.animation = 'slideInRight 0.3s ease-out reverse';
    setTimeout(() => {
      if (document.body.contains(notification)) {
        document.body.removeChild(notification);
        document.head.removeChild(style);
      }
    }, 300);
  }, 3000);
}

// Smart Face Recognition Attendance System - Client-side JavaScript

class AttendanceSystem {
    constructor() {
        this.socket = null;
        this.currentUser = null;
        this.lastRecognitionTime = 0;
        this.init();
    }

    init() {
        // Initialize Socket.IO for real-time updates
        if (typeof io !== 'undefined') {
            this.socket = io();
            this.setupSocketListeners();
        }

        // Set up periodic updates
        this.setupPeriodicUpdates();
        
        // Initialize UI
        this.updateDateTime();
        this.loadInitialData();
    }

    setupSocketListeners() {
        this.socket.on('connect', () => {
            console.log('Connected to server');
            this.showNotification('Connected to attendance system', 'success');
            this.updateConnectionStatus(true);
        });

        this.socket.on('disconnect', () => {
            console.log('Disconnected from server');
            this.showNotification('Connection lost. Reconnecting...', 'error');
            this.updateConnectionStatus(false);
        });

        this.socket.on('attendance_marked', (data) => {
            console.log('Attendance marked:', data);
            this.showNotification(data.message, 'success');
            this.updateLiveBanner(data);
            this.updateRecentAttendance();
            this.updateStats();
        });

        this.socket.on('recognition_update', (data) => {
            this.updateRecognitionDisplay(data);
        });
    }

    setupPeriodicUpdates() {
        // Update datetime every second
        setInterval(() => this.updateDateTime(), 1000);
        
        // Check recognition status every 2 seconds
        setInterval(() => this.checkRecognitionStatus(), 2000);
        
        // Update recent attendance every 30 seconds
        setInterval(() => this.updateRecentAttendance(), 30000);
        
        // Update stats every 60 seconds
        setInterval(() => this.updateStats(), 60000);
    }

    updateDateTime() {
        const now = new Date();
        const options = { 
            weekday: 'long', 
            year: 'numeric', 
            month: 'long', 
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        };
        
        const dateTimeElement = document.getElementById('current-datetime');
        if (dateTimeElement) {
            dateTimeElement.textContent = now.toLocaleDateString('en-US', options);
        }
    }

    async loadInitialData() {
        await Promise.all([
            this.updateRecentAttendance(),
            this.updateStats(),
            this.checkRecognitionStatus()
        ]);
    }

    async checkRecognitionStatus() {
        try {
            const response = await fetch('/api/current_recognition');
            const data = await response.json();
            
            this.updateRecognitionDisplay(data);
            
            // Auto-mark attendance if face recognized
            if (data.name && data.name !== 'Unknown' && data.name !== this.currentUser) {
                const currentTime = Date.now();
                
                // Prevent rapid multiple requests
                if (currentTime - this.lastRecognitionTime > 5000) {
                    this.currentUser = data.name;
                    this.lastRecognitionTime = currentTime;
                    
                    // Wait a bit before marking to ensure stable recognition
                    setTimeout(() => {
                        this.markAttendance(data.name);
                    }, 1500);
                }
            } else if (!data.name || data.name === 'Unknown') {
                this.currentUser = null;
            }
            
        } catch (error) {
            console.error('Error checking recognition status:', error);
        }
    }

    updateRecognitionDisplay(data) {
        const nameEl = document.getElementById('recognized-name');
        const statusTextEl = document.getElementById('status-text');
        const statusEl = document.getElementById('attendance-status');
        
        if (!nameEl || !statusTextEl || !statusEl) return;
        
        if (data.name && data.name !== 'Unknown') {
            nameEl.textContent = data.name;
            statusTextEl.textContent = 'Face recognized! Processing...';
            
            statusEl.className = 'attendance-status status-recognized';
            statusEl.innerHTML = `<i class="fas fa-user-check"></i> Recognized: ${data.name}`;
        } else {
            nameEl.textContent = 'Looking for faces...';
            statusTextEl.textContent = 'Position your face in front of the camera';
            
            statusEl.className = 'attendance-status status-waiting';
            statusEl.innerHTML = '<i class="fas fa-search"></i> Scanning for faces...';
        }
    }

    async markAttendance(name) {
        try {
            // Create a canvas to capture the current video frame
            const videoElement = document.getElementById('video-feed');
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');
            
            // Set canvas size to match video
            canvas.width = videoElement.naturalWidth || 640;
            canvas.height = videoElement.naturalHeight || 480;
            
            // Draw the current video frame to canvas
            ctx.drawImage(videoElement, 0, 0, canvas.width, canvas.height);
            
            // Convert to base64
            const imageData = canvas.toDataURL('image/jpeg', 0.8);
            
            // Send attendance data to server
            const response = await fetch('/mark_attendance', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    name: name,
                    image: imageData,
                    timestamp: new Date().toISOString()
                })
            });
            
            const result = await response.json();
            
            if (result.success) {
                this.showSuccessPopup(name);
                this.updateLastMarked(name);
                
                // Update attendance status
                const statusEl = document.getElementById('attendance-status');
                if (statusEl) {
                    statusEl.className = 'attendance-status status-marked';
                    statusEl.innerHTML = `<i class="fas fa-check-circle"></i> Attendance marked for ${name}`;
                }
                
                // Update displays
                setTimeout(() => {
                    this.updateRecentAttendance();
                    this.updateStats();
                }, 1000);
                
            } else {
                this.showNotification(result.message || 'Failed to mark attendance', 'error');
            }
            
        } catch (error) {
            console.error('Error marking attendance:', error);
            this.showNotification('Network error. Please try again.', 'error');
        }
    }

    showSuccessPopup(name) {
        const popup = document.getElementById('success-popup');
        const message = document.getElementById('popup-message');
        
        if (popup && message) {
            message.innerHTML = `<i class="fas fa-check-circle"></i> Attendance marked for <strong>${name}</strong>!`;
            popup.classList.add('show');
            
            setTimeout(() => {
                popup.classList.remove('show');
            }, 4000);
        }
    }

    showNotification(message, type = 'success') {
        const notification = document.getElementById('notification');
        const messageEl = document.getElementById('notification-message');
        
        if (notification && messageEl) {
            messageEl.textContent = message;
            notification.className = `notification ${type} show`;
            
            setTimeout(() => {
                notification.classList.remove('show');
            }, 4000);
        }
    }

    updateLiveBanner(data) {
        const banner = document.getElementById('live-banner');
        const status = document.getElementById('live-status');
        
        if (banner && status) {
            // Show the attendance alert with animation
            const alertMessage = `🎉 ${data.name.toUpperCase()} marked present at ${new Date(data.time).toLocaleTimeString()}`;
            status.innerHTML = `<i class="fas fa-user-check"></i> ${alertMessage}`;
            banner.classList.add('alert');
            
            // Reset to normal state after 5 seconds
            setTimeout(() => {
                banner.classList.remove('alert');
                status.innerHTML = '<i class="fas fa-broadcast-tower"></i> 🟢 System Online - Monitoring attendance...';
            }, 5000);
        }
    }

    updateConnectionStatus(connected) {
        const status = document.getElementById('live-status');
        if (status) {
            if (connected) {
                status.innerHTML = '<i class="fas fa-broadcast-tower"></i> 🟢 System Online - Monitoring attendance...';
            } else {
                status.innerHTML = '<i class="fas fa-exclamation-triangle"></i> 🔴 Connection Lost - Reconnecting...';
            }
        }
    }

    updateLastMarked(name) {
        const now = new Date();
        const lastMarkedEl = document.getElementById('last-marked');
        const currentNameEl = document.getElementById('current-name');
        
        if (lastMarkedEl) {
            lastMarkedEl.textContent = now.toLocaleTimeString();
        }
        
        if (currentNameEl) {
            currentNameEl.textContent = name;
        }
    }

    async updateRecentAttendance() {
        try {
            const response = await fetch('/api/recent_attendance');
            const data = await response.json();
            
            const container = document.getElementById('recent-attendance');
            if (!container) return;
            
            container.innerHTML = '';
            
            if (data.length === 0) {
                container.innerHTML = `
                    <div class="attendance-item">
                        <div class="attendance-avatar">N/A</div>
                        <div class="attendance-info">
                            <h4>No recent attendance</h4>
                            <p>Waiting for recognition...</p>
                        </div>
                    </div>
                `;
            } else {
                data.forEach(record => {
                    const time = new Date(record.timestamp).toLocaleTimeString();
                    container.innerHTML += `
                        <div class="attendance-item">
                            <div class="attendance-avatar">${record.name.charAt(0).toUpperCase()}</div>
                            <div class="attendance-info">
                                <h4>${record.name}</h4>
                                <p>${time}</p>
                            </div>
                        </div>
                    `;
                });
            }
        } catch (error) {
            console.error('Error updating recent attendance:', error);
        }
    }

    async updateStats() {
        try {
            const response = await fetch('/api/stats');
            const data = await response.json();
            
            const presentCountEl = document.getElementById('present-count');
            const totalStudentsEl = document.getElementById('total-students');
            
            if (presentCountEl) {
                presentCountEl.textContent = data.present_today || 0;
            }
            
            if (totalStudentsEl) {
                totalStudentsEl.textContent = data.total_students || 4;
            }
            
        } catch (error) {
            console.error('Error updating stats:', error);
        }
    }

    // Admin Panel Functions
    async loadAttendanceRecords(dateFilter = null) {
        try {
            let url = '/admin/attendance_logs';
            if (dateFilter) {
                url += `?date=${dateFilter}`;
            }
            
            const response = await fetch(url);
            const data = await response.json();
            
            this.displayAttendanceRecords(data.records);
            this.updateAdminStats(data.stats);
            
        } catch (error) {
            console.error('Error loading attendance records:', error);
            this.showNotification('Failed to load attendance records', 'error');
        }
    }

    displayAttendanceRecords(records) {
        const container = document.getElementById('attendance-records');
        if (!container) return;
        
        container.innerHTML = '';
        
        if (records.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <i class="fas fa-inbox"></i>
                    <p>No attendance records found</p>
                    <p class="subtitle">Students will appear here after marking attendance</p>
                </div>
            `;
        } else {
            records.forEach(record => {
                const time = new Date(record.timestamp).toLocaleString();
                const photo = record.image_url || '/static/images/default-avatar.png';
                
                container.innerHTML += `
                    <div class="table-row">
                        <div>
                            <img src="${photo}" alt="${record.name}" class="student-photo" 
                                 onerror="this.src='/static/images/default-avatar.png'">
                        </div>
                        <div class="student-info">
                            <h4>${record.name}</h4>
                            <p>Student ID: ${record.student_id || 'N/A'}</p>
                        </div>
                        <div>${time}</div>
                        <div>
                            <span class="status-badge status-present">Present</span>
                        </div>
                        <div>
                            <button class="btn btn-secondary btn-sm" onclick="viewDetails('${record._id}')" 
                                    title="View Details">
                                <i class="fas fa-eye"></i>
                            </button>
                        </div>
                    </div>
                `;
            });
        }
    }

    updateAdminStats(stats) {
        const elements = {
            'total-present': stats.present_today || 0,
            'total-registered': stats.total_students || 4,
        };
        
        Object.keys(elements).forEach(id => {
            const el = document.getElementById(id);
            if (el) el.textContent = elements[id];
        });
        
        // Update attendance rate
        const rateEl = document.getElementById('attendance-rate');
        if (rateEl && stats.total_students > 0) {
            const rate = Math.round((stats.present_today / stats.total_students) * 100);
            rateEl.textContent = rate + '%';
        }
        
        // Update last check-in
        const lastEl = document.getElementById('last-checkin');
        if (lastEl && stats.last_checkin) {
            const lastTime = new Date(stats.last_checkin).toLocaleTimeString();
            lastEl.textContent = lastTime;
        }
    }

    async exportToCSV() {
        try {
            const dateFilter = document.getElementById('date-filter')?.value;
            let url = '/admin/export_csv';
            if (dateFilter) {
                url += `?date=${dateFilter}`;
            }
            
            const response = await fetch(url);
            const blob = await response.blob();
            
            const a = document.createElement('a');
            const urlObj = window.URL.createObjectURL(blob);
            a.href = urlObj;
            a.download = `attendance_${dateFilter || 'all'}.csv`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(urlObj);
            
            this.showNotification('CSV exported successfully!', 'success');
            
        } catch (error) {
            console.error('Error exporting CSV:', error);
            this.showNotification('Failed to export CSV', 'error');
        }
    }
}

// Global functions for admin panel
function resetFilter() {
    const filterEl = document.getElementById('date-filter');
    if (filterEl) {
        filterEl.value = '';
        window.attendanceSystem.loadAttendanceRecords();
    }
}

function exportToCSV() {
    if (window.attendanceSystem) {
        window.attendanceSystem.exportToCSV();
    }
}

function viewDetails(recordId) {
    if (window.attendanceSystem) {
        window.attendanceSystem.showNotification(`View details for record: ${recordId}`, 'info');
    }
}

// Initialize the system when DOM is loaded for other pages
document.addEventListener('DOMContentLoaded', function() {
    // Only initialize attendance system if not on the login form page
    if (!document.getElementById('loginForm')) {
        window.attendanceSystem = new AttendanceSystem();
        
        // Set up admin panel specific functionality
        if (document.getElementById('date-filter')) {
            // Admin panel initialization
            const dateFilter = document.getElementById('date-filter');
            if (dateFilter) {
                dateFilter.valueAsDate = new Date(); // Set today as default
                dateFilter.addEventListener('change', function() {
                    window.attendanceSystem.loadAttendanceRecords(this.value);
                });
            }
            
            // Load initial data for admin panel
            window.attendanceSystem.loadAttendanceRecords();
        }
    }
});

// Handle video feed errors
document.addEventListener('DOMContentLoaded', function() {
    const videoFeed = document.getElementById('video-feed');
    if (videoFeed) {
        videoFeed.onerror = function() {
            if (window.attendanceSystem) {
                window.attendanceSystem.showNotification(
                    'Camera feed error. Please check your camera connection.', 
                    'error'
                );
            }
        };
    }
});
