const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  fullName: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true, select: false },
  roles: [{ type: String, enum: ['PASSENGER', 'DRIVER', 'ADMIN'] }],
  phone: String,
  studentId: String,
  department: String,
  vehicleNumber: String,
  vehicleModel: String,
  seatsAvailable: { type: Number, default: 0 },
  verified: { type: Boolean, default: false },
  bio: String,
  profilePicUrl: String,
  averageRating: { type: Number, default: 0 },
  ratingCount: { type: Number, default: 0 }
}, {
  collection: 'users',
  versionKey: false,
  toJSON: {
    virtuals: true,
    transform: (_doc, ret) => {
      delete ret._id;
      delete ret.password;
      delete ret.__v;
      return ret;
    }
  }
});

userSchema.virtual('id').get(function () {
  return this._id?.toString();
});

module.exports = mongoose.model('User', userSchema);
