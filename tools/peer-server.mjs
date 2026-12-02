// Local PeerJS signalling server for offline LAN use and automated tests.
// Usage: node tools/peer-server.mjs   then add ?peer=<this-computer-ip>:9000 to the URLs.
import { PeerServer } from 'peer';
const port = +(process.env.PORT || 9000);
PeerServer({ port, host: process.env.HOST || '0.0.0.0', path: '/', allow_discovery: false });
console.log('PeerJS server on port', port);
