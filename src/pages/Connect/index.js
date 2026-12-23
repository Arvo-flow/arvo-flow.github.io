import React from 'react';
import { Link } from 'react-router-dom';
import Nav from '../../components/Nav';
import Button from '../../components/Button';
import Icon from '../../components/Icon';
import { LOFTEN_TEXT } from '../../lib/loften';
import { Page, Wrap, Card, Title, Lede, Actions } from './styles';

// Sidan lovade «60 sekunders koppling» och svarade Vismakunder «vi har noterat ert intresse och hör av oss». Fortnoxkopplingen
// är pausad, Visma är inte byggt, och servern avvisade varje intresseanmälan, för sidan frågade aldrig efter någon adress (U4-4).
const Connect = () => (
  <Page>
    <Nav variant="public" />
    <Wrap>
      <Card>
        <Title>Skicka fakturorna direkt</Title>
        <Lede>
          Vi har ingen koppling till Fortnox eller Visma i dag. Ladda upp era leverantörsfakturor här, eller skicka dem med mejl.
        </Lede>
        <Lede>{LOFTEN_TEXT.vidarebefordran}</Lede>
        <Actions>
          <Button as={Link} to="/testa-faktura" $variant="gradient" $size="lg" $full>
            Ladda upp en faktura <Icon name="arrow" size={18} />
          </Button>
          <Button as={Link} to="/portfolio" $variant="ghost" $size="md">
            Öppna ert rum
          </Button>
        </Actions>
      </Card>
    </Wrap>
  </Page>
);

export default Connect;
