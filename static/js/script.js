// DOM Elements
const form = document.getElementById('attendanceForm');
const fullNameInput = document.getElementById('fullName');
const rollNumberInput = document.getElementById('rollNumber');
const userTypeSelect = document.getElementById('userType');
const continueBtn = document.getElementById('continueBtn');
const modal = document.getElementById('successModal');

// Error message elements
const fullNameError = document.getElementById('fullNameError');
const rollNumberError = document.getElementById('rollNumberError');
const userTypeError = document.getElementById('userTypeError');

// Help text element
const rollNumberHelp = document.getElementById('rollNumberHelp');

// Validation patterns
const namePattern = /^[a-zA-Z\s]{2,50}$/;
const rollNumberPattern = /^[a-zA-Z0-9]{3,15}$/;

// Initialize the application
document.addEventListener('DOMContentLoaded', function() {
    console.log('DOM loaded - initializing form handlers');
    console.log('Form element:', document.getElementById('attendanceForm'));
    initializeEventListeners();
    updateRollNumberRequirement();
});

function initializeEventListeners() {
    console.log('Adding event listeners...');
    
    // Form submission
    if (form) {
        form.addEventListener('submit', handleFormSubmit);
        console.log('Form submit listener added');
    } else {
        console.error('Form element not found!');
    }
    
    // Input validation listeners
    fullNameInput.addEventListener('input', debounce(() => validateFullName(), 300));
    fullNameInput.addEventListener('blur', validateFullName);
    
    rollNumberInput.addEventListener('input', debounce(() => validateRollNumber(), 300));
    rollNumberInput.addEventListener('blur', validateRollNumber);
    
    userTypeSelect.addEventListener('change', handleUserTypeChange);
    
    // Real-time form validation
    [fullNameInput, rollNumberInput, userTypeSelect].forEach(input => {
        input.addEventListener('input', updateFormValidation);
        input.addEventListener('change', updateFormValidation);
    });
    
    // Enhanced UX: Add focus effects
    [fullNameInput, rollNumberInput, userTypeSelect].forEach(input => {
        input.addEventListener('focus', addFocusEffect);
        input.addEventListener('blur', removeFocusEffect);
    });
}

// Global function for button click (called from HTML)
function handleButtonClick() {
    console.log('Button clicked directly!');
    handleFormSubmit({ preventDefault: () => {} }); // Mock event object
}

function handleFormSubmit(e) {
    e.preventDefault();
    console.log('Form submitted - event intercepted!');
    
    if (!validateForm()) {
        showFormErrors();
        return;
    }
    
    submitForm();
}

function validateForm() {
    const isNameValid = validateFullName();
    const isRollNumberValid = validateRollNumber();
    const isUserTypeValid = validateUserType();
    
    console.log('Form validation:', { isNameValid, isRollNumberValid, isUserTypeValid });
    return isNameValid && isRollNumberValid && isUserTypeValid;
}

function validateFullName() {
    const value = fullNameInput.value.trim();
    const inputGroup = fullNameInput.closest('.input-group');
    
    if (!value) {
        showError(fullNameError, 'Full name is required');
        setValidationState(inputGroup, 'invalid');
        return false;
    }
    
    if (!namePattern.test(value)) {
        showError(fullNameError, 'Please enter a valid name (2-50 characters, letters only)');
        setValidationState(inputGroup, 'invalid');
        return false;
    }
    
    hideError(fullNameError);
    setValidationState(inputGroup, 'valid');
    return true;
}

function validateRollNumber() {
    const value = rollNumberInput.value.trim();
    const userType = userTypeSelect.value;
    const inputGroup = rollNumberInput.closest('.input-group');
    
    // Roll number is required for students
    if (userType === 'student') {
        if (!value) {
            showError(rollNumberError, 'Roll number is required for students');
            setValidationState(inputGroup, 'invalid');
            return false;
        }
        
        if (!rollNumberPattern.test(value)) {
            showError(rollNumberError, 'Please enter a valid roll number (3-15 alphanumeric characters)');
            setValidationState(inputGroup, 'invalid');
            return false;
        }
    } else if (userType === 'admin') {
        // For admin, roll number is optional but if provided, should be valid
        if (value && !rollNumberPattern.test(value)) {
            showError(rollNumberError, 'Please enter a valid roll number (3-15 alphanumeric characters)');
            setValidationState(inputGroup, 'invalid');
            return false;
        }
    }
    
    hideError(rollNumberError);
    setValidationState(inputGroup, userType ? 'valid' : 'neutral');
    return true;
}

function validateUserType() {
    const value = userTypeSelect.value;
    const inputGroup = userTypeSelect.closest('.input-group');
    
    if (!value) {
        showError(userTypeError, 'Please select a user type');
        setValidationState(inputGroup, 'invalid');
        return false;
    }
    
    hideError(userTypeError);
    setValidationState(inputGroup, 'valid');
    return true;
}

function handleUserTypeChange() {
    updateRollNumberRequirement();
    validateRollNumber();
    updateFormValidation();
}

function updateRollNumberRequirement() {
    const userType = userTypeSelect.value;
    const rollNumberLabel = rollNumberInput.previousElementSibling;
    
    if (userType === 'student') {
        rollNumberInput.setAttribute('required', 'true');
        rollNumberInput.placeholder = 'Enter your roll number';
        rollNumberHelp.textContent = 'Roll number is required for students';
        rollNumberHelp.style.color = 'rgba(239, 68, 68, 0.9)';
        
        // Add visual indicator for required field
        if (!rollNumberLabel.textContent.includes('*')) {
            rollNumberLabel.innerHTML = 'Roll Number <span style="color: #ef4444;">*</span>';
        }
    } else if (userType === 'admin') {
        rollNumberInput.removeAttribute('required');
        rollNumberInput.placeholder = 'Optional for administrators';
        rollNumberHelp.textContent = 'Roll number is optional for administrators';
        rollNumberHelp.style.color = 'rgba(255, 255, 255, 0.8)';
        
        // Remove required indicator
        rollNumberLabel.innerHTML = 'Roll Number';
    } else {
        rollNumberInput.removeAttribute('required');
        rollNumberInput.placeholder = 'Required for students; optional for administrators';
        rollNumberHelp.textContent = 'Required for students; optional for administrators';
        rollNumberHelp.style.color = 'rgba(255, 255, 255, 0.8)';
        rollNumberLabel.innerHTML = 'Roll Number';
    }
}

function showError(errorElement, message) {
    errorElement.textContent = message;
    errorElement.classList.add('show');
}

function hideError(errorElement) {
    errorElement.classList.remove('show');
    setTimeout(() => {
        if (!errorElement.classList.contains('show')) {
            errorElement.textContent = '';
        }
    }, 300);
}

function setValidationState(inputGroup, state) {
    inputGroup.classList.remove('valid', 'invalid', 'neutral');
    if (state !== 'neutral') {
        inputGroup.classList.add(state);
    }
}

function showFormErrors() {
    // Add shake animation to form
    const formContainer = document.querySelector('.form-container');
    formContainer.style.animation = 'shake 0.6s ease-in-out';
    
    setTimeout(() => {
        formContainer.style.animation = '';
    }, 600);
}

function addFocusEffect(e) {
    const inputWrapper = e.target.closest('.input-wrapper, .select-wrapper');
    if (inputWrapper) {
        inputWrapper.style.transform = 'scale(1.02)';
        inputWrapper.style.transition = 'transform 0.2s ease';
    }
}

function removeFocusEffect(e) {
    const inputWrapper = e.target.closest('.input-wrapper, .select-wrapper');
    if (inputWrapper) {
        inputWrapper.style.transform = 'scale(1)';
    }
}

function updateFormValidation() {
    const isFormValid = validateForm();
    continueBtn.disabled = !isFormValid;
    
    if (isFormValid) {
        continueBtn.style.opacity = '1';
        continueBtn.style.cursor = 'pointer';
    } else {
        continueBtn.style.opacity = '0.6';
        continueBtn.style.cursor = 'not-allowed';
    }
}

async function submitForm() {
    console.log('submitForm() called');
    
    // Show loading state
    continueBtn.classList.add('loading');
    continueBtn.disabled = true;
    
    // Simulate API call delay
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    // Get form data
    const formData = {
        fullName: fullNameInput.value.trim(),
        rollNumber: rollNumberInput.value.trim(),
        userType: userTypeSelect.value,
        timestamp: new Date().toISOString()
    };
    
    console.log('Form data:', formData);
    
    // Store data (in real app, this would be sent to server)
    localStorage.setItem('attendanceData', JSON.stringify(formData));
    
    // Remove loading state
    continueBtn.classList.remove('loading');
    
    // Redirect based on user type
    console.log('Redirecting to:', formData.userType === 'student' ? '/student' : '/login');
    redirectToNext(formData);
}

function redirectToNext(formData) {
    console.log('redirectToNext called with:', formData);
    
    if (formData.userType === 'student') {
        console.log('Redirecting to student page...');
        // Redirect to student dashboard/webcam page
        window.location.href = '/student';
    } else if (formData.userType === 'admin') {
        console.log('Redirecting to admin login...');
        // Redirect to admin login
        window.location.href = '/login';
    } else {
        console.error('Unknown user type:', formData.userType);
    }
}

function showSuccessModal(data) {
    const userDetails = document.getElementById('userDetails');
    
    userDetails.innerHTML = `
        <p><strong>Name:</strong> ${data.fullName}</p>
        ${data.rollNumber ? `<p><strong>Roll Number:</strong> ${data.rollNumber}</p>` : ''}
        <p><strong>User Type:</strong> ${data.userType.charAt(0).toUpperCase() + data.userType.slice(1)}</p>
        <p><strong>Registered:</strong> ${new Date(data.timestamp).toLocaleString()}</p>
    `;
    
    modal.classList.add('show');
    
    // Add entrance animation
    const modalContent = modal.querySelector('.modal-content');
    modalContent.style.animation = 'slideUp 0.4s ease-out';
}

function closeModal() {
    modal.classList.remove('show');
    
    // Reset form
    resetForm();
    
    // Get stored data for redirection
    const data = JSON.parse(localStorage.getItem('attendanceData'));
    if (data) {
        redirectToNext(data);
    }
}

function resetForm() {
    form.reset();
    
    // Clear all validation states
    document.querySelectorAll('.input-group').forEach(group => {
        group.classList.remove('valid', 'invalid');
    });
    
    // Hide all error messages
    [fullNameError, rollNumberError, userTypeError].forEach(hideError);
    
    // Reset roll number requirements
    updateRollNumberRequirement();
    
    // Reset button state
    continueBtn.disabled = true;
    continueBtn.style.opacity = '0.6';
}

// Utility Functions
function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

// Enhanced accessibility
document.addEventListener('keydown', function(e) {
    // Close modal with Escape key
    if (e.key === 'Escape' && modal.classList.contains('show')) {
        closeModal();
    }
    
    // Submit form with Ctrl+Enter
    if (e.ctrlKey && e.key === 'Enter') {
        if (!continueBtn.disabled) {
            form.dispatchEvent(new Event('submit'));
        }
    }
});

// Add form auto-save functionality
function autoSaveForm() {
    const formData = {
        fullName: fullNameInput.value,
        rollNumber: rollNumberInput.value,
        userType: userTypeSelect.value
    };
    
    localStorage.setItem('attendanceFormDraft', JSON.stringify(formData));
}

// Load auto-saved data on page load
function loadAutoSavedData() {
    const savedData = localStorage.getItem('attendanceFormDraft');
    if (savedData) {
        const data = JSON.parse(savedData);
        
        if (data.fullName) fullNameInput.value = data.fullName;
        if (data.rollNumber) rollNumberInput.value = data.rollNumber;
        if (data.userType) userTypeSelect.value = data.userType;
        
        // Trigger validation and updates
        updateRollNumberRequirement();
        updateFormValidation();
    }
}

// Auto-save on input changes
[fullNameInput, rollNumberInput, userTypeSelect].forEach(input => {
    input.addEventListener('input', debounce(autoSaveForm, 1000));
});

// Load auto-saved data when page loads
window.addEventListener('load', loadAutoSavedData);

// Clear auto-saved data on successful submission
function clearAutoSavedData() {
    localStorage.removeItem('attendanceFormDraft');
}

// Override submitForm to include auto-save clearing
const originalSubmitForm = submitForm;
submitForm = async function() {
    await originalSubmitForm.call(this);
    clearAutoSavedData();
};

// Additional utility function for counter (from your code)
export function setupCounter(element) {
  let counter = 0
  const setCounter = (count) => {
    counter = count
    element.innerHTML = `count is ${counter}`
  }
  element.addEventListener('click', () => setCounter(counter + 1))
  setCounter(0)
}
