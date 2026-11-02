import { BrowserRouter as Router, Route, Routes } from "react-router-dom";
import Login from "./pages/Login";
import Faturamento from "./pages/Faturamento";
import Operacoes from "./pages/Operacoes";
import Investimentos from "./pages/Investimentos";

function App() {


  return (
    <div className="min-h-screen">
      <Router>
        <Routes>
          {/* Página "Not Found" como rota padrão */}

          <Route path="/" element={<Login/>} />
          <Route path="/login" element={<Login/>} />
          <Route path="/faturamento" element={<Faturamento/>} />
          <Route path="/operacoes" element={<Operacoes/>} />
          <Route path="/investimentos" element={<Investimentos/>} />
        </Routes>
      </Router>
    </div>
  )
}

export default App
