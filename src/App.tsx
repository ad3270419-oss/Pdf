/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import AndroidView from './components/AndroidView';
import { AppProvider } from './context/AppContext';

export default function App() {
  return (
    <AppProvider>
      <AndroidView />
    </AppProvider>
  );
}

