import {useState} from 'react';
const pins = [
  ['Power','3V3','Both VCC pins','Use breakouts rated for 3.3 V supply and logic.'],
  ['Ground','GND','Both GND pins + IMU AD0','AD0 low selects address 0x68.'],
  ['I²C data','GPIO21','MPU SDA','Check the address if the IMU is missing.'],
  ['I²C clock','GPIO22','MPU SCL','Keep the clock and data wires short.'],
  ['GPS data','GPIO16','GPS TX','9600 baud · NMEA RMC. Leave GPS RX open.']
];
export default function Hardware() {
  const [pin,setPin] = useState(0);
  return <section className="bench">
    <div className="desk-title"><h1>Vehicle hardware</h1><a href="/wiring.svg" target="_blank" rel="noreferrer">Full size ↗</a></div>
    <div className="bench-grid">
      <figure><img src="/wiring.svg" alt="ESP32-WROOM DevKitC, MPU-6050 and NEO-6M breakout wiring. Connections listed alongside."/>
        <figcaption>Reference layout · Disconnect USB before wiring. Match pin labels on your specific boards.</figcaption>
      </figure>
      <div><h2>Pin reference</h2>
        {pins.map(([label,io,to],i)=><button key={label} onClick={()=>setPin(i)} aria-pressed={pin===i}>
          <i style={{background:['#eb4939','#26364a','#00887a','#3059de','#ba6513'][i]}}/><span>{label}<small>{to}</small></span><b>{io}</b>
        </button>)}
        <p aria-live="polite">{pins[pin][3]}</p>
        <a className="connect" href="#/driver">Open driver telemetry →</a>
      </div>
    </div>
    <ol className="bench-steps">{['Wire with power off','Upload with PlatformIO','Check USB telemetry'].map((s,i)=><li key={s}><b>0{i+1} / {s}</b><p>{['Use one common ground and a shared 3.3 V rail. Keep 5 V off the signal pins.','From the repository root run pio run -d hardware -t upload with a USB data cable.','Close the serial monitor. In Driver, connect at 115200 baud. Expect about 1 g at rest. GPS needs a clear sky.'][i]}</p></li>)}</ol>
  </section>
}
