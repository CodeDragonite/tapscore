// Background tasks must be defined at module scope before the app renders,
// so a Night Mode action tap can run headlessly while the app is killed.
import { defineNightTask } from './src/nightMode';
defineNightTask();

import 'expo-router/entry';
