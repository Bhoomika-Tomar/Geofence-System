const mongoose = require('mongoose');

const connectDB = async () => {
  try {
    const connUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/geofencing';
    console.log(`Connecting to MongoDB at: ${connUri}`);
    await mongoose.connect(connUri);
    console.log('MongoDB Connected successfully.');
  } catch (err) {
    console.error(`MongoDB connection error: ${err.message}`);
    process.exit(1);
  }
};

module.exports = connectDB;
