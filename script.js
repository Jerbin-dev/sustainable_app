// API base URL - change this to your backend URL
const API_BASE = 'http://localhost:3000/api';

let currentUser = null;
let sustainableActions = [];
let rewards = [];
let unlockedRewards = [];

// Initialize the app
async function initApp() {
    showScreen('loginScreen');
    await loadActions();
    await loadRewards();
}

// Screen navigation
function showScreen(screenId) {
    document.querySelectorAll('.screen').forEach(screen => {
        screen.classList.remove('active');
    });
    document.getElementById(screenId).classList.add('active');
}

function showRegister() {
    showScreen('registerScreen');
}

function showLogin() {
    showScreen('loginScreen');
}

// User registration
async function register() {
    const username = document.getElementById('newUsername').value;
    const password = document.getElementById('newPassword').value;
    const email = document.getElementById('email').value;

    if (!username || !password || !email) {
        alert('Please fill all fields');
        return;
    }

    try {
        const response = await fetch(`${API_BASE}/register`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ username, password, email })
        });

        const data = await response.json();

        if (response.ok) {
            alert('Account created successfully! Please login.');
            showLogin();
            // Clear form
            document.getElementById('newUsername').value = '';
            document.getElementById('newPassword').value = '';
            document.getElementById('email').value = '';
        } else {
            alert(data.error || 'Registration failed');
        }
    } catch (error) {
        console.error('Registration error:', error);
        alert('Registration failed. Please try again.');
    }
}

// User login
async function login() {
    const username = document.getElementById('username').value;
    const password = document.getElementById('password').value;

    try {
        const response = await fetch(`${API_BASE}/login`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ username, password })
        });

        const data = await response.json();

        if (response.ok) {
            currentUser = data.user;
            document.getElementById('welcomeUser').textContent = `Welcome, ${currentUser.username}!`;
            updateDashboard();
            await loadActions();
            await loadRewards();
            
            // Check for any unlocked rewards on login
            await checkForUnlockedRewards();
            
            showScreen('appScreen');
        } else {
            alert(data.error || 'Login failed');
        }
    } catch (error) {
        console.error('Login error:', error);
        alert('Login failed. Please try again.');
    }
}

// Logout
function logout() {
    currentUser = null;
    showScreen('loginScreen');
    // Clear form fields
    document.getElementById('username').value = '';
    document.getElementById('password').value = '';
}

// Load actions from backend
async function loadActions() {
    try {
        const response = await fetch(`${API_BASE}/actions`);
        const data = await response.json();
        
        if (response.ok) {
            sustainableActions = data;
            displayActions();
        }
    } catch (error) {
        console.error('Error loading actions:', error);
    }
}

// Load rewards from backend
async function loadRewards() {
    try {
        const response = await fetch(`${API_BASE}/rewards`);
        const data = await response.json();
        
        if (response.ok) {
            rewards = data;
            displayRewards();
        }
    } catch (error) {
        console.error('Error loading rewards:', error);
    }
}

// Display actions in the UI
function displayActions() {
    const actionsList = document.getElementById('actionsList');
    actionsList.innerHTML = '';

    sustainableActions.forEach(action => {
        const isCompleted = currentUser && currentUser.completedActions.includes(action.id);
        
        const actionElement = document.createElement('div');
        actionElement.className = 'action-card';
        actionElement.innerHTML = `
            <div class="action-info">
                <h4>${action.icon} ${action.name}</h4>
                <p>Save ${action.co2_saved}kg CO₂ • Reduce ${action.waste_reduced}kg waste</p>
            </div>
            <button class="btn-action ${isCompleted ? 'completed' : ''}" 
                    onclick="completeAction(${action.id})" 
                    ${isCompleted ? 'disabled' : ''}>
                ${isCompleted ? 'Completed' : `+${action.points} pts`}
            </button>
        `;
        actionsList.appendChild(actionElement);
    });
}

// Display rewards in the UI
function displayRewards() {
    const rewardsList = document.getElementById('rewardsList');
    rewardsList.innerHTML = '';

    rewards.forEach(reward => {
        const isClaimed = currentUser && currentUser.claimedRewards.includes(reward.id);
        const canClaim = currentUser && currentUser.points >= reward.points_required && !isClaimed;
        
        const rewardElement = document.createElement('div');
        rewardElement.className = 'reward-card';
        rewardElement.innerHTML = `
            <div class="reward-info">
                <h4>${reward.icon} ${reward.name}</h4>
                <p>${isClaimed ? '✅ Claimed!' : (canClaim ? 'Available to claim!' : 'Keep going!')}</p>
            </div>
            <div class="reward-points">${reward.points_required} pts</div>
        `;
        rewardsList.appendChild(rewardElement);
    });
}

// Complete an action
async function completeAction(actionId) {
    if (!currentUser) return;

    try {
        const response = await fetch(`${API_BASE}/complete-action`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                userId: currentUser.id,
                actionId: actionId
            })
        });

        const data = await response.json();

        if (response.ok) {
            currentUser = data.user;
            updateDashboard();
            displayActions();
            displayRewards();
            
            // Check for unlocked rewards after completing action
            await checkForUnlockedRewards();
            
            alert(`Great job! You earned ${data.pointsEarned} points!`);
        } else {
            alert(data.error || 'Failed to complete action');
        }
    } catch (error) {
        console.error('Error completing action:', error);
        alert('Failed to complete action. Please try again.');
    }
}

// Check for unlocked rewards
async function checkForUnlockedRewards() {
    if (!currentUser) return;

    try {
        const response = await fetch(`${API_BASE}/user/${currentUser.id}/rewards/unlocked`);
        const unlocked = await response.json();

        if (response.ok && unlocked.length > 0) {
            unlockedRewards = unlocked;
            
            if (unlocked.length === 1) {
                showSingleRewardPopup(unlocked[0]);
            } else {
                showMultipleRewardsPopup(unlocked);
            }
        }
    } catch (error) {
        console.error('Error checking unlocked rewards:', error);
    }
}

// Show single reward popup
function showSingleRewardPopup(reward) {
    document.getElementById('rewardIcon').textContent = reward.icon;
    document.getElementById('rewardTitle').textContent = `You've unlocked: ${reward.name}!`;
    document.getElementById('rewardDescription').textContent = 'Your sustainable efforts are paying off!';
    document.getElementById('rewardPointsBadge').textContent = `${reward.points_required} Points Required`;
    
    // Store the current reward ID for claiming
    document.getElementById('rewardPopup').setAttribute('data-reward-id', reward.id);
    
    document.getElementById('rewardPopup').style.display = 'block';
}

// Show multiple rewards popup
function showMultipleRewardsPopup(rewards) {
    const rewardsList = document.getElementById('multipleRewardsList');
    rewardsList.innerHTML = '';

    rewards.forEach(reward => {
        const rewardElement = document.createElement('div');
        rewardElement.className = 'reward-item';
        rewardElement.innerHTML = `
            <div class="reward-item-icon">${reward.icon}</div>
            <div class="reward-item-name">${reward.name}</div>
            <div class="reward-item-points">${reward.points_required} pts</div>
        `;
        rewardsList.appendChild(rewardElement);
    });

    document.getElementById('multipleRewardsPopup').style.display = 'block';
}

// Close single reward popup
function closeRewardPopup() {
    document.getElementById('rewardPopup').style.display = 'none';
}

// Close multiple rewards popup
function closeMultipleRewardsPopup() {
    document.getElementById('multipleRewardsPopup').style.display = 'none';
}

// Claim a single reward
async function claimReward() {
    const rewardId = document.getElementById('rewardPopup').getAttribute('data-reward-id');
    
    if (!rewardId) return;

    try {
        const response = await fetch(`${API_BASE}/user/${currentUser.id}/rewards/claim`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ rewardId: parseInt(rewardId) })
        });

        const data = await response.json();

        if (response.ok) {
            alert(`🎉 ${data.reward.name} claimed successfully!`);
            closeRewardPopup();
            
            // Refresh user data and rewards display
            await refreshUserData();
        } else {
            alert(data.error || 'Failed to claim reward');
        }
    } catch (error) {
        console.error('Error claiming reward:', error);
        alert('Failed to claim reward. Please try again.');
    }
}

// Claim all rewards (simplified - claims first one for demo)
async function claimAllRewards() {
    if (unlockedRewards.length === 0) return;

    try {
        // Claim all unlocked rewards
        for (const reward of unlockedRewards) {
            const response = await fetch(`${API_BASE}/user/${currentUser.id}/rewards/claim`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ rewardId: reward.id })
            });

            if (!response.ok) {
                const data = await response.json();
                console.error('Failed to claim reward:', data.error);
            }
        }

        alert('🎉 All rewards claimed successfully!');
        closeMultipleRewardsPopup();
        
        // Refresh user data and rewards display
        await refreshUserData();
        
    } catch (error) {
        console.error('Error claiming rewards:', error);
        alert('Failed to claim some rewards. Please try again.');
    }
}

// Refresh user data after claiming rewards
async function refreshUserData() {
    if (!currentUser) return;

    try {
        const response = await fetch(`${API_BASE}/user/${currentUser.id}`);
        const data = await response.json();

        if (response.ok) {
            currentUser = data;
            updateDashboard();
            displayRewards();
        }
    } catch (error) {
        console.error('Error refreshing user data:', error);
    }
}

// Update dashboard with current stats
function updateDashboard() {
    if (!currentUser) return;

    document.getElementById('totalPoints').textContent = currentUser.points;
    document.getElementById('co2Saved').textContent = parseFloat(currentUser.co2_saved).toFixed(1);
    document.getElementById('wasteReduced').textContent = parseFloat(currentUser.waste_reduced).toFixed(1);
}

// Initialize the app when page loads
document.addEventListener('DOMContentLoaded', initApp);