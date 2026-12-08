const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  fullName: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true, select: false },
  roles: [{ type: String, enum: ['PASSENGER', 'DRIVER', 'ADMIN'] }],
  phone: { type: String, trim: true, maxlength: 30 },
  studentId: { type: String, trim: true, maxlength: 40 },
  department: { type: String, trim: true, maxlength: 80 },
  vehicleNumber: { type: String, trim: true, maxlength: 30 },
  vehicleModel: { type: String, trim: true, maxlength: 80 },
  seatsAvailable: { type: Number, default: 0, min: 0, max: 8 },
  verified: { type: Boolean, default: false },
  bio: { type: String, maxlength: 1000 },
  profilePicUrl: { type: String, maxlength: 1000 },
  averageRating: { type: Number, default: 0, min: 0, max: 5 },
  ratingCount: { type: Number, default: 0, min: 0 },
  tokenVersion: { type: Number, default: 0, select: false },
  passwordResetTokenHash: { type: String, select: false },
  passwordResetExpires: { type: Date, select: false }
}, {
  collection: 'users',
  versionKey: false,
  timestamps: true,
  toJSON: {
    virtuals: true,
    transform: (_doc, ret) => {
      delete ret._id;
      delete ret.password;
      delete ret.tokenVersion;
      delete ret.passwordResetTokenHash;
      delete ret.passwordResetExpires;
      delete ret.__v;
      return ret;
    }
  }
});

userSchema.virtual('id').get(function () {
  return this._id?.toString();
});

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
