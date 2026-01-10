// NEW ATTENDANCE HANDLER - BYPASSES CACHE
console.log('🆕 NEW attendance handler loaded - bypassing cache');

// Global function for button click
function handleButtonClick() {
    console.log('✅ NEW HANDLER - Button clicked!');
    
    // Get form values
    const fullName = document.getElementById('fullName').value.trim();
    const rollNumber = document.getElementById('rollNumber').value.trim();
    const userType = document.getElementById('userType').value;
    
    console.log('Form data:', { fullName, rollNumber, userType });
    
    // Basic validation
    if (!fullName) {
        alert('Please enter your full name');
        return;
    }
    
    if (!userType) {
        alert('Please select user type');
        return;
    }
    
    if (userType === 'student' && !rollNumber) {
        alert('Roll number is required for students');
        return;
    }
    
    // Store data
    const formData = {
        fullName: fullName,
        rollNumber: rollNumber,
        userType: userType,
        timestamp: new Date().toISOString()
    };
    
    localStorage.setItem('attendanceData', JSON.stringify(formData));
    console.log('Data stored:', formData);
    
    // Show loading state
    const btn = document.getElementById('continueBtn');
    btn.innerHTML = '<span>Redirecting...</span>';
    btn.disabled = true;
    
    // NEW LOGIC: Redirect based on user type
    setTimeout(() => {
        if (userType === 'student') {
            console.log('🎓 NEW - Redirecting to student portal...');
            window.location.href = '/student';
        } else if (userType === 'admin') {
            console.log('👨‍💼 NEW - Redirecting DIRECTLY to admin dashboard...');
            window.location.href = '/admin';
        }
    }, 500);
}

// Initialize when DOM is loaded
document.addEventListener('DOMContentLoaded', function() {
    console.log('📄 NEW HANDLER - DOM loaded - form handler ready');
    
    // Update roll number requirement based on user type
    const userTypeSelect = document.getElementById('userType');
    if (userTypeSelect) {
        userTypeSelect.addEventListener('change', function() {
            const rollNumberInput = document.getElementById('rollNumber');
            if (this.value === 'student') {
                rollNumberInput.setAttribute('required', 'true');
                rollNumberInput.placeholder = 'Enter your roll number (required)';
            } else {
                rollNumberInput.removeAttribute('required');
                rollNumberInput.placeholder = 'Optional for administrators';
            }
        });
    }
    
    // Form validation
    const continueBtn = document.getElementById('continueBtn');
    const inputs = [
        document.getElementById('fullName'),
        document.getElementById('rollNumber'),
        document.getElementById('userType')
    ];
    
    function updateButtonState() {
        const fullName = document.getElementById('fullName').value.trim();
        const userType = document.getElementById('userType').value;
        const rollNumber = document.getElementById('rollNumber').value.trim();
        
        let isValid = fullName && userType;
        
        if (userType === 'student') {
            isValid = isValid && rollNumber;
        }
        
        continueBtn.disabled = !isValid;
        continueBtn.style.opacity = isValid ? '1' : '0.6';
    }
    
    inputs.forEach(input => {
        if (input) {
            input.addEventListener('input', updateButtonState);
            input.addEventListener('change', updateButtonState);
        }
    });
    
    // Initial state
    updateButtonState();
});
