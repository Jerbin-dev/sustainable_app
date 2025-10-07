const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const pool = require('./config/database');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// User Registration
app.post('/api/register', async (req, res) => {
    try {
        const { username, password, email } = req.body;

        // Check if user exists
        const userExists = await pool.query(
            'SELECT * FROM users WHERE username = $1 OR email = $2',
            [username, email]
        );

        if (userExists.rows.length > 0) {
            return res.status(400).json({ error: 'User already exists' });
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Create user
        const newUser = await pool.query(
            `INSERT INTO users (username, password, email) 
             VALUES ($1, $2, $3) 
             RETURNING id, username, email, points, co2_saved, water_saved, waste_reduced, meals_saved, containers_saved, current_streak, longest_streak`,
            [username, hashedPassword, email]
        );

        res.status(201).json({
            message: 'User created successfully',
            user: newUser.rows[0]
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

// User Login
app.post('/api/login', async (req, res) => {
    try {
        const { username, password } = req.body;

        // Find user
        const userResult = await pool.query(
            'SELECT * FROM users WHERE username = $1',
            [username]
        );

        if (userResult.rows.length === 0) {
            return res.status(400).json({ error: 'Invalid credentials' });
        }

        const user = userResult.rows[0];

        // Check password
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(400).json({ error: 'Invalid credentials' });
        }

        // Get user's completed actions
        const completedActions = await pool.query(
            'SELECT action_id FROM user_actions WHERE user_id = $1 AND DATE(completed_at) = CURRENT_DATE',
            [user.id]
        );

        // Get user's claimed rewards
        const claimedRewards = await pool.query(
            'SELECT reward_id FROM user_rewards WHERE user_id = $1',
            [user.id]
        );

        res.json({
            user: {
                id: user.id,
                username: user.username,
                email: user.email,
                points: user.points,
                co2_saved: user.co2_saved,
                water_saved: user.water_saved,
                waste_reduced: user.waste_reduced,
                meals_saved: user.meals_saved,
                containers_saved: user.containers_saved,
                current_streak: user.current_streak,
                longest_streak: user.longest_streak,
                completedActions: completedActions.rows.map(row => row.action_id),
                claimedRewards: claimedRewards.rows.map(row => row.reward_id)
            }
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Get sustainable actions with categories
app.get('/api/actions', async (req, res) => {
    try {
        const actions = await pool.query(`
            SELECT sa.*, ac.name as category_name, ac.icon as category_icon, ac.description as category_description
            FROM sustainable_actions sa
            JOIN action_categories ac ON sa.category_id = ac.id
            ORDER BY ac.id, sa.id
        `);
        res.json(actions.rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Get categories
app.get('/api/categories', async (req, res) => {
    try {
        const categories = await pool.query('SELECT * FROM action_categories ORDER BY id');
        res.json(categories.rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Get rewards
app.get('/api/rewards', async (req, res) => {
    try {
        const rewards = await pool.query('SELECT * FROM rewards ORDER BY points_required');
        res.json(rewards.rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Check for unlocked rewards
app.get('/api/user/:id/rewards/unlocked', async (req, res) => {
    try {
        const { id } = req.params;

        // Get user's current points
        const userResult = await pool.query(
            'SELECT points FROM users WHERE id = $1',
            [id]
        );

        if (userResult.rows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        const userPoints = userResult.rows[0].points;

        // Get all rewards
        const rewardsResult = await pool.query('SELECT * FROM rewards ORDER BY points_required');

        // Get rewards user has already claimed
        const claimedRewardsResult = await pool.query(
            'SELECT reward_id FROM user_rewards WHERE user_id = $1',
            [id]
        );

        const claimedRewardIds = claimedRewardsResult.rows.map(row => row.reward_id);

        // Find newly unlocked rewards
        const unlockedRewards = rewardsResult.rows.filter(reward => 
            userPoints >= reward.points_required && 
            !claimedRewardIds.includes(reward.id)
        );

        res.json(unlockedRewards);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Claim a reward
app.post('/api/user/:id/rewards/claim', async (req, res) => {
    try {
        const { id } = req.params;
        const { rewardId } = req.body;

        // Check if user exists and has enough points
        const userResult = await pool.query(
            'SELECT points FROM users WHERE id = $1',
            [id]
        );

        if (userResult.rows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        // Get reward details
        const rewardResult = await pool.query(
            'SELECT * FROM rewards WHERE id = $1',
            [rewardId]
        );

        if (rewardResult.rows.length === 0) {
            return res.status(404).json({ error: 'Reward not found' });
        }

        const reward = rewardResult.rows[0];
        const userPoints = userResult.rows[0].points;

        // Check if user has enough points
        if (userPoints < reward.points_required) {
            return res.status(400).json({ error: 'Not enough points' });
        }

        // Check if already claimed
        const existingClaim = await pool.query(
            'SELECT * FROM user_rewards WHERE user_id = $1 AND reward_id = $2',
            [id, rewardId]
        );

        if (existingClaim.rows.length > 0) {
            return res.status(400).json({ error: 'Reward already claimed' });
        }

        // Claim the reward
        await pool.query(
            'INSERT INTO user_rewards (user_id, reward_id) VALUES ($1, $2)',
            [id, rewardId]
        );

        res.json({
            message: 'Reward claimed successfully!',
            reward: reward
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Complete an action with streak tracking
app.post('/api/complete-action', async (req, res) => {
    try {
        const { userId, actionId } = req.body;

        // Start transaction
        const client = await pool.connect();
        
        try {
            await client.query('BEGIN');

            // Get action details
            const actionResult = await client.query(
                'SELECT * FROM sustainable_actions WHERE id = $1',
                [actionId]
            );

            if (actionResult.rows.length === 0) {
                throw new Error('Action not found');
            }

            const action = actionResult.rows[0];

            // Check if already completed today
            const existingAction = await client.query(
                'SELECT * FROM user_actions WHERE user_id = $1 AND action_id = $2 AND DATE(completed_at) = CURRENT_DATE',
                [userId, actionId]
            );

            if (existingAction.rows.length > 0) {
                throw new Error('Action already completed today');
            }

            // Get user's current streak and last action date
            const userResult = await client.query(
                'SELECT current_streak, longest_streak, last_action_date FROM users WHERE id = $1',
                [userId]
            );

            const user = userResult.rows[0];
            const today = new Date().toISOString().split('T')[0];
            const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];

            let newStreak = user.current_streak || 0;
            let newLongestStreak = user.longest_streak || 0;

            // Update streak
            if (user.last_action_date === yesterday) {
                newStreak += 1;
            } else if (user.last_action_date !== today) {
                newStreak = 1;
            }

            if (newStreak > newLongestStreak) {
                newLongestStreak = newStreak;
            }

            // Track specific metrics based on action category
            let mealsIncrement = 0;
            let containersIncrement = 0;

            if (action.category_id === 1) { // Sustainable Meals
                mealsIncrement = 1;
            } else if (action.category_id === 2) { // Reusable Items
                containersIncrement = 1;
            }

            // Record completed action
            await client.query(
                'INSERT INTO user_actions (user_id, action_id, points_earned) VALUES ($1, $2, $3)',
                [userId, actionId, action.points]
            );

            // Update user stats and streak
            await client.query(
                `UPDATE users 
                 SET points = points + $1, 
                     co2_saved = co2_saved + $2, 
                     water_saved = water_saved + $3,
                     waste_reduced = waste_reduced + $4,
                     meals_saved = meals_saved + $5,
                     containers_saved = containers_saved + $6,
                     current_streak = $7,
                     longest_streak = $8,
                     last_action_date = $9
                 WHERE id = $10`,
                [
                    action.points, 
                    action.co2_saved, 
                    action.water_saved, 
                    action.waste_reduced,
                    mealsIncrement,
                    containersIncrement,
                    newStreak,
                    newLongestStreak,
                    today,
                    userId
                ]
            );

            await client.query('COMMIT');

            // Get updated user data
            const updatedUser = await client.query(
                `SELECT id, username, email, points, co2_saved, water_saved, waste_reduced, 
                        meals_saved, containers_saved, current_streak, longest_streak 
                 FROM users WHERE id = $1`,
                [userId]
            );

            // Get today's completed actions
            const completedActions = await client.query(
                'SELECT action_id FROM user_actions WHERE user_id = $1 AND DATE(completed_at) = CURRENT_DATE',
                [userId]
            );

            // Get claimed rewards
            const claimedRewards = await client.query(
                'SELECT reward_id FROM user_rewards WHERE user_id = $1',
                [userId]
            );

            res.json({
                message: 'Action completed successfully',
                user: {
                    ...updatedUser.rows[0],
                    completedActions: completedActions.rows.map(row => row.action_id),
                    claimedRewards: claimedRewards.rows.map(row => row.reward_id)
                },
                pointsEarned: action.points,
                streakUpdated: newStreak !== user.current_streak
            });

        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }

    } catch (error) {
        console.error(error);
        res.status(400).json({ error: error.message });
    }
});

// Get user profile
app.get('/api/user/:id', async (req, res) => {
    try {
        const { id } = req.params;

        const userResult = await pool.query(
            `SELECT id, username, email, points, co2_saved, water_saved, waste_reduced, 
                    meals_saved, containers_saved, current_streak, longest_streak 
             FROM users WHERE id = $1`,
            [id]
        );

        if (userResult.rows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        const completedActions = await pool.query(
            'SELECT action_id FROM user_actions WHERE user_id = $1 AND DATE(completed_at) = CURRENT_DATE',
            [id]
        );

        const claimedRewards = await pool.query(
            'SELECT reward_id FROM user_rewards WHERE user_id = $1',
            [id]
        );

        res.json({
            ...userResult.rows[0],
            completedActions: completedActions.rows.map(row => row.action_id),
            claimedRewards: claimedRewards.rows.map(row => row.reward_id)
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Get user stats summary
app.get('/api/user/:id/stats', async (req, res) => {
    try {
        const { id } = req.params;

        const stats = await pool.query(`
            SELECT 
                u.points,
                u.co2_saved,
                u.water_saved,
                u.waste_reduced,
                u.meals_saved,
                u.containers_saved,
                u.current_streak,
                u.longest_streak,
                COUNT(ua.id) as total_actions,
                COUNT(DISTINCT DATE(ua.completed_at)) as active_days
            FROM users u
            LEFT JOIN user_actions ua ON u.id = ua.user_id
            WHERE u.id = $1
            GROUP BY u.id
        `, [id]);

        if (stats.rows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.json(stats.rows[0]);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});