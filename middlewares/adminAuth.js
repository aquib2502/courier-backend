import jwt from 'jsonwebtoken';

// Roles issued by /api/admin/login. Customer and partner tokens are signed with
// the same secret, so a valid signature alone is not enough.
const ADMIN_ROLES = ['SuperAdmin', 'Operator', 'PickUp', 'Finance', 'DigitalMarketing'];

const adminAuth = (req, res, next) => {
    const token = req.header('Authorization')?.replace('Bearer ', '');

    if (!token) {
        return res.status(401).json({ message: 'Unauthorized. Please log in first.' });
    }

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        if (!ADMIN_ROLES.includes(decoded.role)) {
            return res.status(403).json({ message: 'Admin access required.' });
        }
        req.user = decoded;
        next();
    } catch (err) {
        return res.status(401).json({ message: 'Invalid or expired token. Please log in again.' });
    }
};

export default adminAuth;
