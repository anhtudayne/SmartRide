import { LogBox } from 'react-native';

LogBox.ignoreLogs([
  "Component 'MLRNMapView' re-registered bubbling event",
  'line dasharray requires at least two elements',
]);

import 'expo-router/entry';
