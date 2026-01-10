let stream = null;
let isAttendanceMarked = false;
let currentRecognition = null;
let pollingInterval = null;
let isLoadingAttendance = false; // Flag to prevent multiple simultaneous loads

// Set current date
document.getElementById('currentDate').textContent = new Date().toLocaleDateString();

// Start camera - now uses Flask video feed
function startCamera() {
  try {
    const cameraFeed = document.getElementById('cameraFeed');
    const placeholder = document.getElementById('cameraPlaceholder');
    
    // Show the Flask camera feed
    cameraFeed.classList.remove('hidden');
    placeholder.style.display = 'none';
    
    // Start polling for recognition status
    startRecognitionPolling();
    
    console.log('Camera feed started successfully');
  } catch (error) {
    console.error('Error starting camera feed:', error);
    alert('Unable to start camera feed. Please check if the server is running.');
  }
}

// Stop camera
function stopCamera() {
  const cameraFeed = document.getElementById('cameraFeed');
  const placeholder = document.getElementById('cameraPlaceholder');
  
  cameraFeed.classList.add('hidden');
  placeholder.style.display = 'flex';
  
  // Stop polling
  if (pollingInterval) {
    clearInterval(pollingInterval);
    pollingInterval = null;
  }
}

// Start polling for recognition status
function startRecognitionPolling() {
  if (pollingInterval) return; // Already polling
  
  pollingInterval = setInterval(async () => {
    try {
      const response = await fetch('/api/current_recognition');
      const data = await response.json();
      
      console.log('Recognition poll result:', data); // Debug logging
      
      if (data.name && data.name !== 'Unknown' && data.confidence > 0.01) {
        currentRecognition = data;
        updateRecognitionStatus(data);
        
        // Auto-mark attendance if recognized with reasonable confidence
        if (data.confidence > 0.02 && !isAttendanceMarked) {
          console.log('Auto-marking attendance for:', data.name, 'confidence:', data.confidence);
          autoMarkAttendance(data.name);
        }
      } else {
        // Reset recognition status if no valid face detected
        if (currentRecognition && currentRecognition.name !== 'Unknown') {
          console.log('No valid face detected, resetting status');
          updateRecognitionStatus({ name: 'Unknown', confidence: 0 });
        }
      }
    } catch (error) {
      console.error('Error polling recognition status:', error);
    }
  }, 500); // Poll twice per second for better responsiveness
}

// Update recognition status display
function updateRecognitionStatus(recognition) {
  const statusElement = document.querySelector('.student-name');
  if (statusElement) {
    if (recognition.name && recognition.name !== 'Unknown') {
      statusElement.textContent = `Welcome, ${recognition.name}!`;
      statusElement.style.color = '#4ade80'; // Green color for recognized
      
      // Update button to show ready state
      const btn = document.getElementById('markAttendanceBtn');
      if (!isAttendanceMarked) {
        btn.textContent = `Mark Attendance for ${recognition.name}`;
        btn.style.background = 'linear-gradient(90deg, #22c55e, #16a34a)';
      }
    } else {
      statusElement.textContent = 'Looking for face...';
      statusElement.style.color = '#64748b'; // Gray color for not recognized
      
      // Update button to show waiting state
      const btn = document.getElementById('markAttendanceBtn');
      if (!isAttendanceMarked) {
        btn.textContent = 'Mark Attendance';
        btn.style.background = 'linear-gradient(90deg, #3b82f6, #8b5cf6)';
      }
    }
  }
}

// Auto-mark attendance when face is recognized
async function autoMarkAttendance(recognizedName) {
  try {
    console.log('🎯 Auto-marking attendance for:', recognizedName);
    const response = await fetch('/mark_attendance', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: recognizedName
      })
    });
    
    const result = await response.json();
    console.log('📋 Mark attendance result:', result);
    
    if (result.success) {
      console.log('✅ Attendance marked successfully');
      // Refresh the status display to get actual timestamp
      await checkAttendanceStatus(recognizedName);
    } else {
      console.log('⚠️ Attendance marking failed or already marked:', result.message);
      // Check if already marked (case-insensitive check)
      if (result.message.toLowerCase().includes('already marked')) {
        console.log('⚠️ Confirmed: Already marked, updating UI');
        // Refresh the status display to show current status with actual timestamp
        await checkAttendanceStatus(recognizedName);
        // Show notification to user
        showNotification(result.message, 'info');
      } else {
        // Show other error messages
        showNotification(result.message, 'error');
      }
    }
  } catch (error) {
    console.error('💥 Error marking attendance:', error);
  }
}

// Mark Attendance manually
async function markAttendance() {
  if (isAttendanceMarked) return;
  
        // First, try to get the most recent recognition status
        try {
            const response = await fetch('/api/current_recognition');
            const data = await response.json();
            
            // If we have a valid recognition, use it (lowered threshold to match actual performance)
            if (data.name && data.name !== 'Unknown' && data.confidence > 0.01) {
                console.log('Using current recognition:', data.name, 'confidence:', data.confidence);
                await autoMarkAttendance(data.name);
                return;
            }
            
            // If we have stored recognition, use that (lowered threshold)
            if (currentRecognition && currentRecognition.name && currentRecognition.name !== 'Unknown' && currentRecognition.confidence > 0.01) {
                console.log('Using stored recognition:', currentRecognition.name, 'confidence:', currentRecognition.confidence);
                await autoMarkAttendance(currentRecognition.name);
                return;
            }
        } catch (error) {
            console.error('Error getting current recognition:', error);
        }  // Only prompt if no face is recognized
  const name = prompt('Face not recognized. Please enter your name:');
  if (name && name.trim()) {
    await autoMarkAttendance(name.trim());
  }
}

// Handle successful attendance marking
function markAttendanceSuccess(name, timestamp = null) {
  isAttendanceMarked = true;

  // Update button
  const btn = document.getElementById('markAttendanceBtn');
  btn.textContent = '✓ Attendance Marked Successfully';
  btn.disabled = true;
  btn.style.background = '#22c55e';

  // Format the time - use provided timestamp or current time
  let timeStr;
  if (timestamp) {
    try {
      const timeObj = new Date(timestamp);
      timeStr = timeObj.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
    } catch (e) {
      timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
    }
  } else {
    timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
  }

  // Update status
  const status = document.getElementById('attendanceStatus');
  status.className = 'status-indicator status-marked';
  status.innerHTML = `
    <div class="status-content">
      <span class="status-icon icon-check"></span>
      <div>
        <p class="status-text">Present ✓</p>
        <p class="status-date">Marked: ${timeStr}</p>
      </div>
    </div>
  `;

  // Show success message
  showNotification(`Attendance marked successfully for ${name}!`, 'success');
  
  // Stop polling after successful marking
  if (pollingInterval) {
    clearInterval(pollingInterval);
    pollingInterval = null;
  }
}

// Handle already marked attendance
function markAttendanceAlreadyMarked(timestamp = null) {
  console.log('🔄 Handling already marked attendance - updating status display');
  
  const btn = document.getElementById('markAttendanceBtn');
  btn.textContent = '✓ Already Marked Today';
  btn.disabled = true;
  btn.style.background = '#6b7280';
  
  // Format the time - use provided timestamp or current time
  let timeStr;
  if (timestamp) {
    try {
      const timeObj = new Date(timestamp);
      timeStr = timeObj.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
    } catch (e) {
      timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
    }
  } else {
    timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
  }
  
  // FORCE UPDATE THE STATUS DISPLAY
  const statusElement = document.getElementById('attendanceStatus');
  statusElement.className = 'status-indicator status-marked';
  statusElement.innerHTML = `
    <div class="status-content">
      <span class="status-icon icon-check"></span>
      <div>
        <p class="status-text">Present ✓</p>
        <p class="status-date">Marked: ${timeStr}</p>
      </div>
    </div>
  `;
  
  isAttendanceMarked = true;
  
  showNotification('Attendance already marked for today!', 'info');
}

// Show notification
function showNotification(message, type = 'info') {
  // Create notification element
  const notification = document.createElement('div');
  notification.className = `notification notification-${type}`;
  notification.textContent = message;
  
  // Style the notification
  notification.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    padding: 15px 20px;
    border-radius: 8px;
    color: white;
    font-weight: 500;
    z-index: 1000;
    animation: slideIn 0.3s ease-out;
  `;
  
  // Set background color based on type
  switch(type) {
    case 'success':
      notification.style.background = '#22c55e';
      break;
    case 'error':
      notification.style.background = '#ef4444';
      break;
    case 'info':
      notification.style.background = '#3b82f6';
      break;
    default:
      notification.style.background = '#6b7280';
  }
  
  // Add to page
  document.body.appendChild(notification);
  
  // Remove after 3 seconds
  setTimeout(() => {
    notification.remove();
  }, 3000);
}

// Add CSS for notification animation
const style = document.createElement('style');
style.textContent = `
  @keyframes slideIn {
    from {
      transform: translateX(100%);
      opacity: 0;
    }
    to {
      transform: translateX(0);
      opacity: 1;
    }
  }
`;
document.head.appendChild(style);

// Logout
function logout() {
  if (confirm('Are you sure you want to logout?')) {
    // Stop camera and polling before logout
    stopCamera();
    window.location.href = "/";
  }
}

// Check attendance status for current user
async function checkAttendanceStatus(studentName) {
  try {
    console.log('🔍 Checking attendance status for:', studentName);
    const response = await fetch(`/api/attendance_status/${encodeURIComponent(studentName)}`);
    
    if (!response.ok) {
      console.error('❌ API response not OK:', response.status, response.statusText);
      return;
    }
    
    const statusData = await response.json();
    console.log('📊 Status response:', statusData);
    
    const statusElement = document.getElementById('attendanceStatus');
    const btn = document.getElementById('markAttendanceBtn');
    
    if (statusData.marked) {
      console.log('✅ Attendance already marked, updating UI');
      // Attendance already marked
      isAttendanceMarked = true;
      
      // Format the timestamp properly
      let timeStr;
      try {
        const timeObj = new Date(statusData.timestamp);
        timeStr = timeObj.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
      } catch (e) {
        console.error('Error parsing timestamp:', e);
        timeStr = 'Unknown time';
      }
      
      // Update status display
      statusElement.className = 'status-indicator status-marked';
      statusElement.innerHTML = `
        <div class="status-content">
          <span class="status-icon icon-check"></span>
          <div>
            <p class="status-text">Present ✓</p>
            <p class="status-date">Marked: ${timeStr}</p>
          </div>
        </div>
      `;
      
      // Update button
      btn.textContent = '✓ Already Marked Today';
      btn.disabled = true;
      btn.style.background = '#6b7280';
      
    } else {
      console.log('❌ Attendance not marked yet');
      // Attendance not marked yet
      isAttendanceMarked = false;
      
      // Keep default "Not Marked" display
      statusElement.className = 'status-indicator status-not-marked';
      statusElement.innerHTML = `
        <div class="status-content">
          <span class="status-icon icon-x"></span>
          <div>
            <p class="status-text">Not Marked</p>
            <p class="status-date">Today: <span id="currentDate">${new Date().toLocaleDateString()}</span></p>
          </div>
        </div>
      `;
      
      // Keep button enabled
      btn.textContent = 'Mark Attendance';
      btn.disabled = false;
      btn.style.background = 'linear-gradient(90deg, #3b82f6, #8b5cf6)';
    }
    
  } catch (error) {
    console.error('💥 Error checking attendance status:', error);
    // Keep default "Not Marked" status on error
  }
}

// Update recent attendance to include today's date when attendance is marked
function updateRecentAttendanceWithToday(name) {
  console.log('🔄 Updating recent attendance with today\'s date');
  
  const attendanceList = document.querySelector('.attendance-list');
  const today = new Date();
  const todayStr = today.toLocaleDateString();
  
  // Create today's attendance entry
  const todayEntry = `
    <div class="attendance-item">
      <span class="attendance-date">${todayStr} (Today)</span>
      <span class="attendance-status status-present">Present</span>
    </div>
  `;
  
  // Just reload the attendance list - no need for complex checking
  loadRecentAttendance().catch(error => {
    console.error('Error loading attendance:', error);
    // If loading fails, just show today's entry
    attendanceList.innerHTML = todayEntry;
  });
}

// Load recent attendance on page load
async function loadRecentAttendance() {
  // Prevent multiple simultaneous loads
  if (isLoadingAttendance) {
    console.log('⏸️ Already loading attendance, skipping...');
    return;
  }
  
  isLoadingAttendance = true;
  const attendanceList = document.querySelector('.attendance-list');
  
  try {
    // Get current student name - use multiple sources
    let studentName = localStorage.getItem('studentName');
    
    // Fallback: Try to get from the welcome message on the page
    if (!studentName || studentName === 'Student') {
      const welcomeElement = document.querySelector('.student-name') || document.getElementById('studentName');
      if (welcomeElement) {
        const welcomeText = welcomeElement.textContent;
        const match = welcomeText.match(/Welcome, (.+)!/i);
        if (match && match[1]) {
          studentName = match[1].trim();
          localStorage.setItem('studentName', studentName);
          console.log('📝 Updated studentName from page:', studentName);
        }
      }
    }
    
    // Final fallback
    if (!studentName) {
      studentName = 'Student';
    }
    
    console.log('📅 Loading recent attendance for:', studentName);
    
    // Show loading state
    attendanceList.innerHTML = `
      <div class="attendance-item">
        <span class="attendance-date">Loading...</span>
        <span class="attendance-status">-</span>
      </div>
    `;
    
    // Use general recent attendance endpoint (simpler and more reliable)
    let records = [];
    
    const response = await fetch('/api/recent_attendance');
    console.log('📡 API Response status:', response.status);
    
    if (response.ok) {
      const allRecords = await response.json();
      console.log('📊 All recent attendance records received:', allRecords);
      console.log('📊 Number of records:', allRecords.length);
      
      // Filter for current user (case-insensitive)
      records = allRecords.filter(record => {
        const matches = record.name && record.name.toLowerCase() === studentName.toLowerCase();
        console.log(`🔍 Checking record: ${record.name} === ${studentName}? ${matches}`);
        return matches;
      }).slice(-10); // Get last 10 records
      
      console.log('📊 Filtered records for', studentName, ':', records);
      console.log('📊 Number of filtered records:', records.length);
    } else {
      console.error('❌ API Response not OK:', response.status, response.statusText);
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    
    if (records && records.length > 0) {
      // Sort by date (most recent first) and add "(Today)" label
      const today = new Date().toLocaleDateString();
      attendanceList.innerHTML = records.reverse().map(record => {
        // Use check_in_time if available, otherwise parse timestamp
        let displayTime = '';
        let recordDate = '';
        
        try {
          if (record.check_in_time) {
            displayTime = record.check_in_time;
          }
          
          // Parse the timestamp more robustly
          const timestamp = record.timestamp;
          let dateObj;
          
          // Handle different timestamp formats
          if (timestamp.includes('T')) {
            // ISO format: 2025-12-23T19:55:29+05:30
            dateObj = new Date(timestamp);
          } else {
            // CSV format: 2025-12-23 19:55:29
            dateObj = new Date(timestamp.replace(' ', 'T'));
          }
          
          recordDate = dateObj.toLocaleDateString();
          
          // If no check_in_time provided, format from timestamp
          if (!displayTime) {
            displayTime = dateObj.toLocaleTimeString('en-US', { 
              hour: '2-digit', 
              minute: '2-digit',
              hour12: true 
            });
          }
        } catch (e) {
          console.error('Error parsing timestamp:', record.timestamp, e);
          recordDate = 'Invalid date';
          displayTime = '';
        }
        
        const isToday = recordDate === today;
        return `
          <div class="attendance-item">
            <span class="attendance-date">${recordDate}${isToday ? ' (Today)' : ''} ${displayTime ? '- ' + displayTime : ''}</span>
            <span class="attendance-status status-present">Present</span>
          </div>
        `;
      }).join('');
      console.log('✅ Recent attendance loaded successfully');
    } else {
      attendanceList.innerHTML = `
        <div class="attendance-item">
          <span class="attendance-date">No records found</span>
          <span class="attendance-status">-</span>
        </div>
      `;
      console.log('ℹ️ No attendance records found for user');
    }
  } catch (error) {
    console.error('💥 Error loading recent attendance:', error);
    console.error('Error stack:', error.stack);
    // Show a user-friendly message
    attendanceList.innerHTML = `
      <div class="attendance-item">
        <span class="attendance-date">Unable to load attendance</span>
        <span class="attendance-status">-</span>
      </div>
    `;
  } finally {
    isLoadingAttendance = false;
  }
}

// Auto-start camera and load data when page loads
window.addEventListener('load', async () => {
  // Get student name from the template (server-side data)
  const studentNameElement = document.getElementById('studentName');
  const studentNameText = studentNameElement.textContent;
  
  // Extract student name from "Welcome, [Name]!" format
  let studentName = 'Student';
  const match = studentNameText.match(/Welcome, (.+)!/);
  if (match && match[1]) {
    studentName = match[1].trim();
  }
  
  // Get stored form data for roll number (if available)
  const storedData = localStorage.getItem('attendanceData');
  let studentRoll = 'Unknown';
  
  // First priority: Use stored data from form submission
  if (storedData) {
    try {
      const data = JSON.parse(storedData);
      if (data.rollNumber && data.rollNumber.trim()) {
        studentRoll = data.rollNumber.trim();
        console.log('📋 Found stored roll number from form:', studentRoll);
      }
    } catch (error) {
      console.log('⚠️ Error parsing stored data:', error);
    }
  }
  
  // Fallback: Default roll number mapping for known students (only if no stored data)
  if (studentRoll === 'Unknown') {
    const rollNumberMap = {
      'harsha': 'CS2021001',
      'dhivya': 'CS2021002', 
      'ragini': 'CS2021003',
      'azhagan': 'CS2021004',
      'daniel': 'CS2021005',
      'gowsik': 'CS2021006',
      'lakxitha': 'CS2021007',
      'naveeth': 'CS2021008',
      'pragathis': 'CS2021009',
      'ravi': 'CS2021010'
    };
    
    if (rollNumberMap[studentName.toLowerCase()]) {
      studentRoll = rollNumberMap[studentName.toLowerCase()];
      console.log('📋 Using default roll number mapping:', studentRoll);
    }
  }
  
  // Update roll number display - commented out as roll number removed from UI
  // document.getElementById('studentRoll').textContent = `Roll No: ${studentRoll}`;
  
  // Store for later use
  localStorage.setItem('studentName', studentName);
  localStorage.setItem('studentRoll', studentRoll);
  
  console.log('Using student name for attendance check:', studentName);
  
  // Check attendance status first
  await checkAttendanceStatus(studentName);
  
  // Start camera and load data
  startCamera();
  loadRecentAttendance();
});

// Clean up when page is unloaded
window.addEventListener('beforeunload', () => {
  stopCamera();
});
